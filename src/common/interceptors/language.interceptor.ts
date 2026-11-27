import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class LanguageInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) { }

  async intercept(context: ExecutionContext, next: CallHandler<any>): Promise<Observable<any>> {
    const ctx = context.switchToHttp();
    const request = ctx.getRequest<Request & { user?: any; language?: string }>();

    try {
      const user = (request as any).user;
      if (user && user.millId) {
        // Fetch mill language once per request and attach to request
        //const mill = await this.prisma.mill.findUnique({ where: { id: user.millId }, select: { language: true } });

       // (request as any).language = mill?.language ?? 'BN';
        
      }
    } catch (e) {
      // Non-fatal: do not block request pipeline if language fetch fails
      (request as any).language = 'BN';
    }

    return next.handle();
  }
}
