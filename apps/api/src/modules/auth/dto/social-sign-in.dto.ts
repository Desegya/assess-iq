import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator'
import { SESSION_CLIENTS, type SessionClient } from './login.dto'
import { PRIVACY_NOTICE_VERSION } from './register-student.dto'

export const SOCIAL_PROVIDERS = ['GOOGLE', 'APPLE'] as const
export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number]

/** Proof, straight from Google or Apple, of who is at the keyboard. */
export class SocialProofDto {
  @IsIn(SOCIAL_PROVIDERS)
  provider!: SocialProvider

  @IsString()
  @MinLength(20)
  @MaxLength(5000)
  idToken!: string
}

export class SocialSignInDto extends SocialProofDto {
  /** Apple only: exchanged once, so the link can be ended when the account is deleted. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  authorizationCode?: string

  /** Apple shares the name with the app or page, not in the token, and only the first time. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string

  /** Sent when asked to confirm an existing NightKlass account. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  password?: string

  /** Sent once the learner has agreed to create a new account. */
  @IsOptional()
  @IsIn([PRIVACY_NOTICE_VERSION], { message: 'Please review the current privacy notice' })
  privacyNoticeVersion?: string

  /** A friend's invite code. A wrong one never stops the sign-up. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  referralCode?: string

  @IsOptional()
  @IsIn(SESSION_CLIENTS)
  client?: SessionClient
}
