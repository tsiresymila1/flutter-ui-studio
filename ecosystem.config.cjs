// PM2 process definition. Caddy proxies flutter-studio.miladev.site -> 127.0.0.1:3009.
module.exports = {
  apps: [
    {
      name: "flutter-ui-studio",
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3009 -H 127.0.0.1",
      cwd: __dirname,
      env: { NODE_ENV: "production" },
      max_memory_restart: "600M",
      autorestart: true,
    },
  ],
};
