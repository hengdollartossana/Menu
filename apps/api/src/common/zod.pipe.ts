import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';
import { AppError } from './errors.js';

/** `@Body(valid(schema)) input: z.infer<typeof schema>` */
export function valid<S extends z.ZodType>(schema: S): PipeTransform<unknown, z.infer<S>> {
  return {
    transform(value: unknown) {
      const parsed = schema.safeParse(value);
      if (parsed.success) return parsed.data;
      const issue = parsed.error.issues[0];
      throw new AppError('INVALID_INPUT', issue ? `${issue.path.join('.')}: ${issue.message}` : 'Invalid input');
    },
  };
}
