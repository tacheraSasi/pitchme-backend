import {
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { PitchService } from './pitch.service';
import { Express } from 'express';
import multer from 'multer';

@Controller('pitch')
export class PitchController {
  constructor(private pitchService: PitchService) {}

  async detect(@UploadedFile() file: multer.File) {
  @UseInterceptors(FileInterceptor('audio'))
  async detect(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new Error('No audio file uploaded');
    const pcmData = await this.pitchService.getPcmDataFromWav(file.buffer); // Pass buffer directly
    if (!pcmData) return { pitch: null, note: 'Unknown' };

    const pitch = await this.pitchService.detectPitch(pcmData);
    const note = this.pitchService.frequencyToNote(pitch);
    return { pitch, note };
  }
}
