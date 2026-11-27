import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../auth.types';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload): Promise<JwtPayload> {
    if (payload.tokenType === 'refresh') {
      throw new UnauthorizedException(
        'A refresh token cannot authenticate requests.',
      );
    }

    const user = await this.prisma.user.findFirst({
      where: {
        id: payload.sub,
        isActive: true,
        deletedAt: null,
      },
      select: {
        id: true,
        hotelId: true,
        phone: true,
        role: true,
        hotel: { select: { isActive: true, deletedAt: true } },
      },
    });

    if (
      !user ||
      (user.hotelId && (!user.hotel?.isActive || user.hotel.deletedAt !== null))
    ) {
      throw new UnauthorizedException('The user account is unavailable.');
    }

    return {
      sub: user.id,
      hotelId: user.hotelId,
      role: user.role,
      phone: user.phone,
    };
  }
}
