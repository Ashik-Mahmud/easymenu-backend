import { Role } from '@prisma/client';

export interface JwtPayload {
  sub: string;
  hotelId: string | null;
  role: Role;
  phone: string;
  tokenType?: 'refresh';
}
