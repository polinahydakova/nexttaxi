import { z } from 'zod';
import { 
  insertUserSchema, insertCarSchema, insertPartSchema, 
  insertStandardWorkSchema, insertRepairRequestSchema, 
  insertWorkOrderSchema, insertWorkActSchema,
  users, cars, parts, standardWorks, repairRequests, workOrders, workActs, syncLogs
} from './schema';

export const errorSchemas = {
  validation: z.object({ message: z.string(), field: z.string().optional() }),
  notFound: z.object({ message: z.string() }),
  unauthorized: z.object({ message: z.string() }),
  internal: z.object({ message: z.string() }),
};

export const api = {
  auth: {
    login: {
      method: 'POST' as const,
      path: '/api/auth/login' as const,
      input: z.object({ username: z.string(), password: z.string() }),
      responses: {
        200: z.custom<typeof users.$inferSelect>(),
        401: errorSchemas.unauthorized,
      },
    },
    logout: {
      method: 'POST' as const,
      path: '/api/auth/logout' as const,
      responses: {
        200: z.object({ message: z.string() }),
      },
    },
    me: {
      method: 'GET' as const,
      path: '/api/auth/me' as const,
      responses: {
        200: z.custom<typeof users.$inferSelect>(),
        401: errorSchemas.unauthorized,
      },
    }
  },
  cars: {
    list: {
      method: 'GET' as const,
      path: '/api/cars' as const,
      responses: { 200: z.array(z.custom<typeof cars.$inferSelect>()) },
    },
    create: {
      method: 'POST' as const,
      path: '/api/cars' as const,
      input: insertCarSchema,
      responses: { 201: z.custom<typeof cars.$inferSelect>() },
    },
  },
  requests: {
    list: {
      method: 'GET' as const,
      path: '/api/requests' as const,
      responses: { 200: z.array(z.custom<typeof repairRequests.$inferSelect>()) },
    },
    create: {
      method: 'POST' as const,
      path: '/api/requests' as const,
      input: insertRepairRequestSchema,
      responses: { 201: z.custom<typeof repairRequests.$inferSelect>() },
    },
    update: {
      method: 'PATCH' as const,
      path: '/api/requests/:id' as const,
      input: insertRepairRequestSchema.partial(),
      responses: { 200: z.custom<typeof repairRequests.$inferSelect>() },
    }
  },
  workOrders: {
    list: {
      method: 'GET' as const,
      path: '/api/work-orders' as const,
      responses: { 200: z.array(z.custom<typeof workOrders.$inferSelect>()) },
    },
    create: {
      method: 'POST' as const,
      path: '/api/work-orders' as const,
      input: insertWorkOrderSchema,
      responses: { 201: z.custom<typeof workOrders.$inferSelect>() },
    },
  },
  workActs: {
    list: {
      method: 'GET' as const,
      path: '/api/work-acts' as const,
      responses: { 200: z.array(z.custom<typeof workActs.$inferSelect>()) },
    },
    create: {
      method: 'POST' as const,
      path: '/api/work-acts' as const,
      input: insertWorkActSchema,
      responses: { 201: z.custom<typeof workActs.$inferSelect>() },
    },
    update: {
      method: 'PATCH' as const,
      path: '/api/work-acts/:id' as const,
      input: insertWorkActSchema.partial(),
      responses: { 200: z.custom<typeof workActs.$inferSelect>() },
    }
  },
  parts: {
    list: {
      method: 'GET' as const,
      path: '/api/parts' as const,
      responses: { 200: z.array(z.custom<typeof parts.$inferSelect>()) },
    },
  },
  standardWorks: {
    list: {
      method: 'GET' as const,
      path: '/api/standard-works' as const,
      responses: { 200: z.array(z.custom<typeof standardWorks.$inferSelect>()) },
    },
  },
  mechanics: {
    list: {
      method: 'GET' as const,
      path: '/api/mechanics' as const,
      responses: { 200: z.array(z.custom<typeof users.$inferSelect>()) },
    }
  }
};

export function buildUrl(path: string, params?: Record<string, string | number>): string {
  let url = path;
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (url.includes(`:${key}`)) {
        url = url.replace(`:${key}`, String(value));
      }
    });
  }
  return url;
}
