import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Length } from 'class-validator';

export class UpdateTeamDto {
  @ApiProperty({ example: 'Nhóm đồ án A (đã đổi tên)', description: 'Tên mới của team' })
  @IsNotEmpty({ message: 'Tên team không được để trống' })
  @IsString({ message: 'Tên team phải là chuỗi ký tự' })
  @Length(1, 255, { message: 'Tên team dài tối đa 255 ký tự' })
  name: string;
}
