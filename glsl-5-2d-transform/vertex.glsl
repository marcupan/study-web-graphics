#version 300 es

// Вхідні атрибути
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texcoord;

// Uniform для матриці трансформації 4x4
uniform mat4 u_matrix;

// Вихідна змінна для текстурних координат
out vec2 v_texcoord;

void main() {
    // Множимо вхідну позицію (розширену до vec4) на матрицю трансформації
    gl_Position = u_matrix * vec4(a_position, 0.0, 1.0);
    // Передаємо текстурні координати без змін
    v_texcoord = a_texcoord;
}
