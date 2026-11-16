import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNotEmpty, Min } from 'class-validator';

export class TransferOwnershipDto {
  @ApiProperty({
    example: 2,
    description: 'ID người dùng của thành viên sẽ trở thành chủ sở hữu mới của team',
  })
  @IsNotEmpty({ message: 'new_owner_user_id không được để trống' })
  @IsInt({ message: 'new_owner_user_id phải là số nguyên' })
  @Min(1, { message: 'new_owner_user_id phải lớn hơn 0' })
  new_owner_user_id!: number;
}
