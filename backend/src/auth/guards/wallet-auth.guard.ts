import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from '../auth.service';

@Injectable()
export class WalletAuthGuard implements CanActivate {
  constructor(private authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const { walletAddress, signature, message } = request.body;

    if (!walletAddress || !signature || !message) {
      throw new UnauthorizedException('Missing wallet authentication data');
    }

    const isValid = await this.authService.verifyWalletSignature(
      message,
      signature,
      walletAddress,
    );

    if (!isValid) {
      throw new UnauthorizedException('Invalid wallet signature');
    }

    return true;
  }
}
