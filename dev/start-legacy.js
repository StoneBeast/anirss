'use strict';

// Old frontend/API regression reference only. Supported source deployment
// entry points deliberately select the assembled Vue + Fastify runtime.
process.env.ANIRSS_LEGACY_DEV = '1';
require('../app/server/index.js');
