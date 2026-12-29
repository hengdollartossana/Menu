import { Controller, Get, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AppError } from '../common/errors.js';
import { StorageService } from './storage.service.js';

/** Serves pictures for STORAGE_DRIVER=local only. */
@Controller('files')
export class FilesController {
  constructor(private readonly storage: StorageService) {}

  @Get(':key')
  get(@Param('key') key: string, @Res() res: Response) {
    if (!/^[0-9a-f-]{36}\.webp$/.test(key)) throw new AppError('NOT_FOUND', 'No such file');
    res.sendFile(key, { root: this.storage.localDir, maxAge: '365d', immutable: true }, (error) => {
      if (error && !res.headersSent) res.status(404).json({ code: 'NOT_FOUND', message: 'No such file' });
    });
  }
}
