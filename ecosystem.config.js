// SecondBoot — production PM2 ecosystem (Malaysia VPS, /var/www/secondboot).
// Backend :4001, frontend :3106, worker for BullMQ jobs + expiry sweeps.
// Env comes from backend/.env and frontend/.env.local on the box (never
// committed); NODE_ENV=production is set here so a missing env file fails
// fast instead of booting in dev mode. Node is called directly — never npx.
// Run from the repo root on the box:
//   pm2 start ecosystem.config.js && pm2 save
module.exports = {
  apps: [
    {
      name: "secondboot-api",
      cwd: "/var/www/secondboot/backend",
      script: "node",
      args: "dist/server.js",
      env: { NODE_ENV: "production" },
      max_memory_restart: "512M",
    },
    {
      name: "secondboot-web",
      cwd: "/var/www/secondboot/frontend",
      script: "node",
      args: "node_modules/next/dist/bin/next start -p 3106",
      env: { NODE_ENV: "production" },
      max_memory_restart: "1G",
    },
    {
      name: "secondboot-worker",
      cwd: "/var/www/secondboot/backend",
      script: "node",
      args: "dist/worker.js",
      env: { NODE_ENV: "production" },
      max_memory_restart: "512M",
    },
  ],
};
