import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CreateTodoDto } from './dto/create-todo.dto.js';
import { UpdateTodoDto } from './dto/update-todo.dto.js';
import { TodosService } from './todos.service.js';

@ApiTags('Todos')
@Controller('todos')
export class TodosController {
  constructor(private readonly todosService: TodosService) {}

  @Get()
  @ApiOperation({ summary: 'Lấy danh sách tất cả todos' })
  @ApiResponse({ status: 200, description: 'Danh sách todos thành công' })
  findAll() {
    return this.todosService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Lấy chi tiết 1 todo theo ID' })
  @ApiParam({ name: 'id', description: 'ID của todo', example: 1 })
  @ApiResponse({ status: 200, description: 'Tìm thấy todo' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy todo' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.todosService.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'Tạo mới một todo' })
  @ApiResponse({ status: 201, description: 'Tạo todo thành công' })
  create(@Body() createTodoDto: CreateTodoDto) {
    return this.todosService.create(createTodoDto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Cập nhật một todo theo ID' })
  @ApiParam({ name: 'id', description: 'ID của todo cần cập nhật', example: 1 })
  @ApiResponse({ status: 200, description: 'Cập nhật todo thành công' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy todo' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateTodoDto: UpdateTodoDto,
  ) {
    return this.todosService.update(id, updateTodoDto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Xóa một todo theo ID' })
  @ApiParam({ name: 'id', description: 'ID của todo cần xóa', example: 1 })
  @ApiResponse({ status: 200, description: 'Xóa todo thành công' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy todo' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.todosService.remove(id);
  }
}
