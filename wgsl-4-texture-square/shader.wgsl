// --- Bindings for Texture and Sampler ---
// @binding(0): Текстура, з якої читаємо колір
@group(0) @binding(0) var t_diffuse: texture_2d<f32>;
// @binding(1): Семплер, визначає *як* читати з текстури (фільтрація, повторення)
@group(0) @binding(1) var s_diffuse: sampler;

// --- Vertex Input Structure ---
// Описує дані, що приходять *в* вершинний шейдер з буфера вершин
struct VertexInput {
    @location(0) position: vec2f, // Позиція вершини (з буфера)
    @location(1) tex_coord: vec2f, // Текстурні координати (з буфера)
};

// --- Vertex Output Structure ---
// Описує дані, що передаються з вершинного у фрагментний шейдер
struct VertexOutput {
    @builtin(position) position: vec4f, // Кінцева позиція в кліп-просторі
    @location(0) tex_coord: vec2f,      // Текстурні координати (інтерполюються)
};

// --- Вершинний Шейдер ---
// Тепер приймає дані з буфера вершин (VertexInput)
@vertex
fn vs_main(input: VertexInput) -> VertexOutput {
    var output: VertexOutput;
    // Перетворюємо 2D позицію з буфера у vec4f для кліп-простору
    output.position = vec4f(input.position, 0.0, 1.0);
    // Просто передаємо текстурні координати далі для інтерполяції
    output.tex_coord = input.tex_coord;
    return output;
}

// --- Фрагментний Шейдер ---
// Приймає інтерпольовані текстурні координати та семплює текстуру
@fragment
fn fs_main(@location(0) tex_coord: vec2f) -> @location(0) vec4f {
    // textureSample бере колір з текстури t_diffuse,
    // використовуючи правила семплера s_diffuse,
    // у точці, вказаній інтерпольованими текстурними координатами tex_coord.
    return textureSample(t_diffuse, s_diffuse, tex_coord);
}
