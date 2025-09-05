#version 300 es
// Вимагаємо високу точність для симуляції
#ifdef GL_FRAGMENT_PRECISION_HIGH
 precision highp float;
#else
 precision mediump float;
#endif

// Вхідні атрибути поточної частинки
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_vel;
layout(location = 2) in float a_lifetime;
layout(location = 3) in float a_startTime; // Час старту для затримки появи

// Uniforms для параметрів симуляції
uniform float u_deltaTime;
uniform float u_time;
uniform vec2 u_gravity;

// Вихідні змінні (varyings), які будуть записані в буфер
// Назви ("out_...") мають точно співпадати з тими, що вказуються
// в gl.transformFeedbackVaryings() в JavaScript.
out vec2 out_pos;
out vec2 out_vel;
out float out_lifetime;
out float out_startTime;

// Простий генератор псевдовипадкових чисел (для перезапуску)
float random(vec2 st) {
    return fract(sin(dot(st.xy, vec2(12.9898,78.233))) * 43758.5453123);
}

void main() {
    // Якщо частинка ще не "народилася" (чекає свого startTime)
    if (u_time < a_startTime) {
        // Просто копіюємо її поточний стан у вихідні змінні
        out_pos = a_pos;
        out_vel = a_vel;
        out_lifetime = a_lifetime;
        out_startTime = a_startTime;
        // Не обчислюємо gl_Position, бо растеризація вимкнена
        gl_Position = vec4(-2.0); // Поза екраном (не важливо при RASTERIZER_DISCARD)
        return;
    }

    // === Логіка Оновлення Активної Частинки ===
    float lifetime = a_lifetime - u_deltaTime;
    vec2 pos = a_pos;
    vec2 vel = a_vel;
    float startTime = a_startTime; // Зберігаємо час старту

    // Перезапуск частинки, якщо її час життя вичерпався або вона вилетіла за межі екрану
    if (lifetime <= 0.0 || pos.y < -1.1) {
        // Генеруємо псевдовипадкові значення на основі унікальних параметрів частинки
        vec2 randBase = vec2(a_startTime * 0.123 + float(gl_VertexID) * 0.456, lifetime * 0.789);
        vec2 randFactors = vec2(random(randBase), random(randBase.yx));

        pos = vec2(randFactors.x * 2.0 - 1.0, 1.05 + randFactors.y * 0.1); // Зверху екрану, випадковий X
        vel = vec2((randFactors.y - 0.5) * 0.1, -0.05 - randFactors.x * 0.1); // Невелика початкова швидкість вниз і вбік
        lifetime = 2.0 + randFactors.x * 3.0; // Новий час життя (2-5 сек)
        startTime = u_time + randFactors.y * 1.0; // Затримка наступного старту (0-1 сек)
    } else {
        // Оновлення швидкості під дією гравітації
        vel = vel + u_gravity * u_deltaTime;
        // Оновлення позиції
        pos = pos + vel * u_deltaTime;

        // Просте відбиття від бічних стінок
        if (pos.x < -1.0 || pos.x > 1.0) {
            vel.x *= -0.6; // Зменшуємо швидкість при відбитті
            pos.x = clamp(pos.x, -1.0, 1.0);
        }
        // Можна додати відбиття від нижньої/верхньої стінки аналогічно
    }

    // Записуємо оновлені дані у вихідні змінні
    out_pos = pos;
    out_vel = vel;
    out_lifetime = lifetime;
    out_startTime = startTime;

    // Цей gl_Position не використовується при вимкненій растеризації
    gl_Position = vec4(-2.0);
}
