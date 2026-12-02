import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function removeSqliteArtifacts(dbPath: string): void {
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    const candidate = `${dbPath}${suffix}`;
    if (fs.existsSync(candidate)) {
      fs.rmSync(candidate, { force: true });
    }
  }
}

function runPrismaCommand(
  rootDir: string,
  args: string[],
  envOverrides?: Record<string, string>
): void {
  const prismaCli = path.resolve(rootDir, "node_modules/prisma/build/index.js");
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PRISMA_HIDE_UPDATE_MESSAGE: "1",
    ...envOverrides,
  };

  if (fs.existsSync(prismaCli)) {
    execFileSync(process.execPath, [prismaCli, ...args], {
      cwd: rootDir,
      env,
      stdio: "pipe",
    });
    return;
  }

  const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
  execFileSync(npxCmd, ["prisma", ...args], {
    cwd: rootDir,
    env,
    stdio: "pipe",
  });
}

export default async function setup(): Promise<void> {
  const rootDir = process.cwd();
  const sourceSchemaPath = path.resolve(rootDir, "prisma/schema.prisma");
  const prismaTmpDir = path.resolve(rootDir, "node_modules/.prisma");
  const testClientDir = path.join(prismaTmpDir, "test-client");
  const testSchemaPath = path.join(prismaTmpDir, "test-schema.prisma");
  const testHashPath = path.join(prismaTmpDir, "test-schema.hash");
  const baseDbPath = path.join(prismaTmpDir, "test-base.db");

  fs.mkdirSync(prismaTmpDir, { recursive: true });

  const sourceSchema = fs.readFileSync(sourceSchemaPath, "utf8");
  const testClientPosix = testClientDir.replace(/\\/g, "/");

  const sqliteSchema = sourceSchema
    .replace(
      /provider\s*=\s*"prisma-client-js"/,
      `provider = "prisma-client-js"\n  output   = "${testClientPosix}"`
    )
    .replace(/provider\s*=\s*"postgresql"/, 'provider = "sqlite"');

  const schemaHash = crypto
    .createHash("sha256")
    .update(sqliteSchema)
    .digest("hex");

  const existingHash = fs.existsSync(testHashPath)
    ? fs.readFileSync(testHashPath, "utf8").trim()
    : "";
  const clientEntryExists = fs.existsSync(path.join(testClientDir, "index.js"));
  const schemaExists = fs.existsSync(testSchemaPath);

  if (!schemaExists || existingHash !== schemaHash || !clientEntryExists) {
    fs.writeFileSync(testSchemaPath, sqliteSchema, "utf8");
    runPrismaCommand(rootDir, ["generate", "--schema", testSchemaPath]);
    fs.writeFileSync(testHashPath, schemaHash, "utf8");
  }

  removeSqliteArtifacts(baseDbPath);
  const baseDbUrl = `file:${baseDbPath.replace(/\\/g, "/")}`;
  runPrismaCommand(
    rootDir,
    [
      "db",
      "push",
      "--schema",
      testSchemaPath,
      "--force-reset",
      "--skip-generate",
    ],
    { DATABASE_URL: baseDbUrl }
  );

  const targets = [
    path.resolve(rootDir, "prisma/test.db"),
    path.resolve(rootDir, "prisma/dev.db"),
    path.resolve(rootDir, "prisma/vitest-runtime.db"),
  ];

  for (const target of targets) {
    removeSqliteArtifacts(target);
    fs.copyFileSync(baseDbPath, target);
  }
}
