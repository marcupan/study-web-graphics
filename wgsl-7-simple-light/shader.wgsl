// --- Bindings ---
@group(0) @binding(0) var t_diffuse: texture_2d<f32>;    // Текстура
@group(0) @binding(1) var s_diffuse: sampler;          // Семплер
@group(0) @binding(2) var<uniform> uTransform: mat4x4<f32>; // Матриця трансформації
// НОВЕ: @binding(3): Uniform буфер для параметрів світла
struct LightUniforms {
    // Напрямок світла (в світових координатах). Має бути нормалізованим.
    // Використовуємо vec3f, але в JS буфері може потребувати вирівнювання (padding).
    direction: vec3f,
    // Колір світла
    color: vec3f, // vec3f достатньо для кольору (RGB)
};
@group(0) @binding(3) var<uniform> uLight: LightUniforms;

// --- Vertex Input Structure ---
// Додаємо нормаль @location(2)
struct VertexInput {
    @location(0) position: vec2f,  // Позиція вершини
    @location(1) tex_coord: vec2f, // Текстурні координати
    @location(2) normal: vec3f,    // Нормаль вершини (з буфера)
};

// --- Vertex Output Structure ---
// Додаємо передачу трансформованої нормалі @location(1)
struct VertexOutput {
    @builtin(position) position: vec4f, // Кінцева позиція
    @location(0) tex_coord: vec2f,      // Текстурні координати (інтерполюються)
    @location(1) world_normal: vec3f,   // Нормаль у світових координатах (інтерполюється)
};

// --- Вершинний Шейдер ---
// Тепер трансформує і позицію, і нормаль
@vertex
fn vs_main(input: VertexInput) -> VertexOutput {
    var output: VertexOutput;

    // Трансформуємо позицію вершини у кліп-простір
    output.position = uTransform * vec4f(input.position, 0.0, 1.0);

    // Трансформуємо нормаль з модельного простору у світовий.
    // УВАГА: Цей простий метод (множення на 3x3 частину матриці моделі)
    // працює коректно лише для обертання та рівномірного масштабування.
    // Для нерівномірного масштабування потрібна інверсна транспонована матриця (normal matrix).
    // Множимо на vec4f(..., 0.0), щоб врахувати лише обертання/масштаб.
    output.world_normal = normalize((uTransform * vec4f(input.normal, 0.0)).xyz);

    // Передаємо текстурні координати без змін
    output.tex_coord = input.tex_coord;
    return output;
}

// --- Фрагментний Шейдер ---
// Обчислює дифузне освітлення за моделлю Ламберта
@fragment
fn fs_main(input: VertexOutput) -> @location(0) vec4f {
    // Отримуємо базовий колір з текстури
    let base_color = textureSample(t_diffuse, s_diffuse, input.tex_coord);

    // Нормалізуємо інтерпольовану нормаль (інтерполяція може змінити довжину вектора)
    let normal = normalize(input.world_normal);

    // Напрямок світла вже має бути нормалізованим (з uniform буфера)
    let light_dir = uLight.direction; // Напрямок ДО світла

    // Обчислюємо коефіцієнт Ламберта: скалярний добуток між нормаллю та напрямком світла.
    // max(..., 0.0) гарантує, що освітлення не буде від'ємним для поверхонь,
    // що відвернуті від світла.
    let diffuse_factor = max(dot(normal, light_dir), 0.0);

    // Розраховуємо кінцевий колір освітленого фрагмента
    // Колір = БазовийКолір * КолірСвітла * КоефіцієнтЛамберта
    let final_rgb = base_color.rgb * uLight.color * diffuse_factor;

    // Повертаємо кінцевий колір, зберігаючи альфа-канал з текстури
    return vec4f(final_rgb, base_color.a);
}
