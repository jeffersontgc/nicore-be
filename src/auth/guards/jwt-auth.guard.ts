import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/** Guard JWT para controllers REST. */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}
