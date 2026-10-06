import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateTodoDto } from './dto/create-todo.dto.js';
import { UpdateTodoDto } from './dto/update-todo.dto.js';

export interface Todo {
  id: number;
  title: string;
  description?: string;
  completed: boolean;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class TodosService {
  private todos: Todo[] = [
    {
      id: 1,
      title: 'Khởi tạo dự án NestJS',
      description: 'Cài đặt và chạy thử server với endpoint /health',
      completed: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 2,
      title: 'Học về CRUD Module',
      description: 'Tạo module Todos với đầy đủ GET, POST, PATCH, DELETE',
      completed: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  private nextId = 3;

  findAll(): Todo[] {
    return this.todos;
  }

  findOne(id: number): Todo {
    const todo = this.todos.find((t) => t.id === id);
    if (!todo) {
      throw new NotFoundException(`Không tìm thấy todo với ID = ${id}`);
    }
    return todo;
  }

  create(dto: CreateTodoDto): Todo {
    const newTodo: Todo = {
      id: this.nextId++,
      title: dto.title,
      description: dto.description,
      completed: dto.completed ?? false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.todos.push(newTodo);
    return newTodo;
  }

  update(id: number, dto: UpdateTodoDto): Todo {
    const todo = this.findOne(id);

    if (dto.title !== undefined) todo.title = dto.title;
    if (dto.description !== undefined) todo.description = dto.description;
    if (dto.completed !== undefined) todo.completed = dto.completed;
    todo.updatedAt = new Date();

    return todo;
  }

  remove(id: number): { message: string; deletedId: number } {
    const index = this.todos.findIndex((t) => t.id === id);
    if (index === -1) {
      throw new NotFoundException(`Không tìm thấy todo với ID = ${id}`);
    }
    this.todos.splice(index, 1);
    return {
      message: `Đã xóa thành công todo với ID = ${id}`,
      deletedId: id,
    };
  }
}
