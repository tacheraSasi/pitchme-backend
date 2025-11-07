import {
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { PitchService } from './pitch.service';
import { Public } from 'src/modules/auth/decorator/public.decorator';

@Public()
@Controller('pitch')
export class PitchController {
  constructor(private pitchService: PitchService) {}

  @Post('detect')
  @UseInterceptors(FileInterceptor('audio'))
  async detect(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new Error('No audio file uploaded');
    const pcmData = await this.pitchService.getPcmDataFromWav(file.buffer);
    if (!pcmData) return { pitch: null, note: 'Unknown' };

    const pitch = await this.pitchService.detectPitch(pcmData);
    const note = this.pitchService.frequencyToNote(pitch);
    return { pitch, note };
  }
}
