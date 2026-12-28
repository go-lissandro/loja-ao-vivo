import { randomUUID } from 'node:crypto';
import { LoggerModule } from 'nestjs-pino';

/** One JSON line per request, with an id that also goes back in the response. No cookie in the log. */
export const Logging = LoggerModule.forRootAsync({
  useFactory: () => ({
    pinoHttp: {
      level: process.env.LOG_LEVEL ?? 'info',
      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id'];
        const id = typeof incoming === 'string' && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
      redact: ['req.headers.cookie', 'req.headers["x-signature"]', 'res.headers["set-cookie"]'],
    },
  }),
});
