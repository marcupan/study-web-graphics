#version 300 es

// Вхідні атрибути
layout(location = 0) in vec3 a_position; // Тепер vec3 для позиції
layout(location = 1) in vec2 a_texcoord;
layout(location = 2) in vec3 a_normal;   // Додано нормаль

// Uniforms для матриць
uniform mat4 u_modelMatrix;          // Матриця моделі (трансформація об'єкта)
uniform mat4 u_viewProjectionMatrix; // Об'єднана матриця виду та проєкції камери
uniform mat3 u_normalMatrix;         // Матриця для трансформації нормалей (інверсна транспонована 3x3 від modelMatrix)

// Вихідні дані для фрагментного шейдера
out vec2 v_texcoord;
out vec3 v_worldNormal; // Нормаль у світових координатах

void main() {
    // Розраховуємо позицію вершини у світовому просторі
    vec4 worldPosition = u_modelMatrix * vec4(a_position, 1.0);

    // Розраховуємо кінцеву позицію в кліп-просторі
    gl_Position = u_viewProjectionMatrix * worldPosition;

    // Трансформуємо нормаль з модельного у світовий простір за допомогою normalMatrix
    // Нормалізуємо результат, оскільки інтерполяція може змінити довжину
    v_worldNormal = normalize(u_normalMatrix * a_normal);

    // Передаємо текстурні координати
    v_texcoord = a_texcoord;
}
