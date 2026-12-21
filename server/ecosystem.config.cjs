// PM2 process file for BeamCade multiplayer.
// MUST stay at 1 instance in fork mode: rooms live in process memory.
module.exports = {
  apps: [
    {
      name: 'beamcade-mp',
      cwd: __dirname,
      script: 'index.js',
      interpreter: 'node',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      autorestart: true,
      max_restarts: 20,
      min_uptime: '5s',
      kill_timeout: 8000,
      env: {
        NODE_ENV: 'production',
        PORT: 8787,
        HOST: '127.0.0.1'
      }
    }
  ]
};
