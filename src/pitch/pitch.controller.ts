import { Controller } from '@nestjs/common';
import { PitchService } from './pitch.service';

@Controller('pitch')
export class PitchController {
  constructor(private readonly pitchService: PitchService) {}
}
