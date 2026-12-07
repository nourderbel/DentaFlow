import { randomBytes, scrypt } from "node:crypto";
import { createInterface } from "node:readline";
import mariadb from "mariadb";

const hashPassword = (password) =>
  new Promise((resolve, reject) => {
    const salt = randomBytes(16).toString("hex");
    scrypt(password, salt, 64, (error, key) =>
      error ? reject(error) : resolve(`scrypt$${salt}$${key.toString("hex")}`),
    );
  });

function readHidden(prompt) {
  const input = process.stdin;
  process.stdout.write(prompt);
  if (!input.isTTY || typeof input.setRawMode !== "function") {
    const rl = createInterface({ input, output: process.stdout });
    return new Promise((resolve) => rl.question("", (value) => {
      rl.close();
      resolve(value);
    }));
  }

  return new Promise((resolve, reject) => {
    let value = "";
    const onData = (chunk) => {
      const key = chunk.toString("utf8");
      if (key === "\u0003") {
        input.setRawMode(false);
        input.pause();
        reject(new Error("Saisie annulée."));
        return;
      }
      if (key === "\r" || key === "\n") {
        input.setRawMode(false);
        input.pause();
        process.stdout.write("\n");
        resolve(value);
        return;
      }
      if (key === "\u007f" || key === "\b") {
        value = value.slice(0, -1);
        return;
      }
      value += key;
    };
    input.setRawMode(true);
    input.resume();
    input.on("data", onData);
  }).finally(() => {
    input.removeAllListeners("data");
  });
}

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL absente. Lance : node --env-file=.env.local scripts\\create-platform-admin.mjs");
  process.exit(1);
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
const question = (prompt) => new Promise((resolve) => rl.question(prompt, resolve));
const fullName = (await question("Nom complet du super-admin : ")).trim();
const email = (await question("E-mail de connexion : ")).trim().toLowerCase();
rl.close();
const resetExistingPassword = process.argv.includes("--reset-password");

if (fullName.length < 2 || fullName.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("Informations invalides : nom requis et e-mail valide.");
  process.exit(1);
}

const url = new URL(process.env.DATABASE_URL);
const connection = await mariadb.createConnection({
  host: url.hostname,
  port: Number(url.port) || 3306,
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  database: url.pathname.slice(1),
  insertIdAsNumber: true,
});

try {
  const userColumns = await connection.query("SHOW COLUMNS FROM users");
  const tenantColumn = userColumns.find((column) => column.Field === "tenant_id");
  const roleColumn = userColumns.find((column) => column.Field === "role");
  if (!tenantColumn || !roleColumn) throw new Error("La table users ne contient pas les colonnes tenant_id et role.");

  if (tenantColumn.Null !== "YES") {
    const tenantType = String(tenantColumn.Type);
    if (!/^[a-zA-Z0-9(), ]+$/.test(tenantType)) throw new Error("Type de colonne tenant_id non pris en charge.");
    await connection.query(`ALTER TABLE users MODIFY COLUMN tenant_id ${tenantType} NULL DEFAULT NULL`);
  }

  const roleType = String(roleColumn.Type).toLowerCase();
  const roleVarchar = /^varchar\((\d+)\)/.exec(roleType);
  if (!roleVarchar || Number(roleVarchar[1]) < 32) {
    const roleDefault = typeof roleColumn.Default === "string" && /^[A-Z_]+$/.test(roleColumn.Default)
      ? ` DEFAULT '${roleColumn.Default}'`
      : "";
    await connection.query(`ALTER TABLE users MODIFY COLUMN role VARCHAR(32) NOT NULL${roleDefault}`);
  }

  await connection.query(`
    CREATE TABLE IF NOT EXISTS platform_admins (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      full_name VARCHAR(160) NOT NULL,
      email VARCHAR(254) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      session_version INT UNSIGNED NOT NULL DEFAULT 0,
      last_login_at TIMESTAMP(3) NULL,
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      UNIQUE KEY uq_platform_admin_email (email)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  const existingAdmins = await connection.query(
    `SELECT id, full_name AS fullName, email, password_hash AS passwordHash, is_active AS isActive
       FROM platform_admins WHERE LOWER(email) = LOWER(?) LIMIT 1`,
    [email],
  );
  const existingUsers = await connection.query(
    `SELECT id, role FROM users
      WHERE tenant_id IS NULL AND LOWER(email) = LOWER(?) LIMIT 1`,
    [email],
  );
  const existingAdmin = existingAdmins[0];
  const existingUser = existingUsers[0];

  if (existingAdmin) {
    if (existingUser && String(existingUser.role).toUpperCase() !== "SUPER_ADMIN") {
      throw new Error("Cette adresse e-mail est déjà associée à un autre compte global.");
    }
    let passwordHash = existingAdmin.passwordHash;
    let isActive = Number(existingAdmin.isActive) ? 1 : 0;
    if (resetExistingPassword) {
      const password = await readHidden("Nouveau mot de passe (12 caractères minimum) : ");
      if (password.length < 12 || password.length > 128) {
        throw new Error("Le mot de passe doit contenir de 12 à 128 caractères.");
      }
      passwordHash = await hashPassword(password);
      isActive = 1;
    }
    await connection.beginTransaction();
    try {
      if (resetExistingPassword) {
        await connection.query(
          `UPDATE platform_admins
              SET password_hash = ?, is_active = 1, session_version = session_version + 1
            WHERE id = ?`,
          [passwordHash, existingAdmin.id],
        );
      }
      if (existingUser) {
        await connection.query(
          `UPDATE users SET full_name = ?, password_hash = ?, role = 'SUPER_ADMIN',
                            is_active = ?, deleted_at = NULL
            WHERE id = ? AND tenant_id IS NULL`,
          [existingAdmin.fullName, passwordHash, isActive, existingUser.id],
        );
      } else {
        await connection.query(
          `INSERT INTO users (tenant_id, full_name, email, password_hash, role, is_active, deleted_at)
           VALUES (NULL, ?, ?, ?, 'SUPER_ADMIN', ?, NULL)`,
          [existingAdmin.fullName, existingAdmin.email, passwordHash, isActive],
        );
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    }
    if (resetExistingPassword) {
      console.log(`Mot de passe réinitialisé et compte réactivé · ${email}`);
    } else if (!isActive) {
      console.log(`Compte super-admin désactivé. Pour le réactiver et définir un nouveau mot de passe, relancez avec --reset-password.`);
    } else {
      console.log(`Compte super-admin synchronisé dans users · ${email}`);
    }
  } else {
    if (existingUser) throw new Error("Cette adresse e-mail est déjà utilisée par un compte global.");
    const password = await readHidden("Mot de passe (8 caractères minimum) : ");
    if (password.length < 8 || password.length > 128) {
      throw new Error("Le mot de passe doit contenir de 12 à 128 caractères.");
    }
    const passwordHash = await hashPassword(password);
    await connection.beginTransaction();
    try {
      await connection.query(
        "INSERT INTO platform_admins (full_name, email, password_hash) VALUES (?, ?, ?)",
        [fullName, email, passwordHash],
      );
      await connection.query(
        `INSERT INTO users (tenant_id, full_name, email, password_hash, role, is_active, deleted_at)
         VALUES (NULL, ?, ?, ?, 'SUPER_ADMIN', 1, NULL)`,
        [fullName, email, passwordHash],
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    }
    const loginPath = process.env.PLATFORM_LOGIN_PATH?.trim();
    const portalPath = loginPath && /^\/[A-Za-z0-9_-]{16,128}$/.test(loginPath)
      ? loginPath
      : "configurer PLATFORM_LOGIN_PATH";
    console.log(`Super-admin créé. Portail : ${portalPath} · ${email}`);
  }
} catch (error) {
  console.error("Échec de création du super-admin :", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await connection.end();
}
