// --- Bindings ---
// @binding(0): Текстура
@group(0) @binding(0) var t_diffuse: texture_2d<f32>;
// @binding(1): Семплер
@group(0) @binding(1) var s_diffuse: sampler;
// @binding(2): НОВЕ - Uniform буфер для матриці трансформації (4x4)
@group(0) @binding(2) var<uniform> uTransform: mat4x4<f32>;


// --- Vertex Input Structure ---
// (Без змін: позиція та текстурні координати з буфера)
struct VertexInput {
    @location(0) position: vec2f,
    @location(1) tex_coord: vec2f,
};

// --- Vertex Output Structure ---
// (Без змін: позиція в кліп-просторі та текстурні координати)
struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) tex_coord: vec2f,
};

// --- Вершинний Шейдер ---
// Тепер множить вхідну позицію на матрицю трансформації
@vertex
fn vs_main(input: VertexInput) -> VertexOutput {
    var output: VertexOutput;

    // НОВЕ: Множимо вхідну 2D позицію (розширену до vec4f)
    // на матрицю трансформації з uniform буфера.
    // Порядок множення важливий: Матриця * Вектор
    output.position = uTransform * vec4f(input.position, 0.0, 1.0);

    // Текстурні координати передаємо без змін
    output.tex_coord = input.tex_coord;
    return output;
}

// --- Фрагментний Шейдер ---
// (Без змін: так само семплює текстуру)
@fragment
fn fs_main(@location(0) tex_coord: vec2f) -> @location(0) vec4f {
    return textureSample(t_diffuse, s_diffuse, tex_coord);
}
