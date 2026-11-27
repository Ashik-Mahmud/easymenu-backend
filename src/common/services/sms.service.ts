import { Injectable } from '@nestjs/common';

@Injectable()
export class SmsService {
  async sendOtp(_phone: string, _otp: string): Promise<void> {
    // TODO: Integrate Bangladeshi SMS Gateway (e.g., SSL Wireless / BulkSMSBD / GreenWeb) here
    void _phone;
    void _otp;
    await Promise.resolve();
  }
}
