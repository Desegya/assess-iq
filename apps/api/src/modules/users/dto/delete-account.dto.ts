import { Type } from 'class-transformer'
import { Equals, IsOptional, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator'
import { SocialProofDto } from '../../auth/dto/social-sign-in.dto'

/** Proves it is really them with either their password or a fresh Google or Apple sign-in. */
export class DeleteAccountDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password?: string

  @IsOptional()
  @ValidateNested()
  @Type(() => SocialProofDto)
  social?: SocialProofDto

  // Typed confirmation guards against accidental or scripted one-click deletion.
  @Equals('DELETE MY ACCOUNT')
  confirmation!: string
}
