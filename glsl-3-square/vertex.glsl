#version 300 es

// Вхідний атрибут: тільки позиція вершини (2D)
layout(location = 0) in vec2 a_position;

void main() {
    // Вихідна позиція в кліп-просторі [-1, 1]
    gl_Position = vec4(a_position, 0.0, 1.0);
}
