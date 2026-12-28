import { ArrayMaxSize, ArrayMinSize, IsArray, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator'
import { Transform } from 'class-transformer'
import { ApiProperty } from '@nestjs/swagger'

const tidy = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value)

export class RenameBankDto {
  @ApiProperty({ example: 'Midsemester test' })
  @Transform(tidy)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string
}

export class CreateBankDto extends RenameBankDto {
  @ApiProperty({ description: 'The class this bank belongs to' })
  @IsString()
  courseId!: string
}

export class MoveQuestionsDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  questionIds!: string[]

  @ApiProperty({ nullable: true, description: 'Where to put them; null takes them out of any bank' })
  @ValidateIf((_, v) => v !== null)
  @IsString()
  bankId!: string | null
}
