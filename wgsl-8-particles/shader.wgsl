// --- Структура Частинки ---
// Зберігає стан однієї частинки.
// Використовуємо vec4f для позиції та ще один vec4f для швидкості та часу життя
// для кращого вирівнювання даних у storage буферах (std140 layout).
struct Particle {
    // position.xy = поточна позиція
    // position.zw = не використовується (padding)
    position: vec4f,
    // velocity.xy = поточна швидкість
    // velocity.z = час життя (lifetime)
    // velocity.w = не використовується (padding)
    velocity: vec4f,
};

// --- Структура Параметрів Симуляції ---
struct SimParams {
    delta_time: f32,     // Час, що пройшов з попереднього кадру
    // Додаємо padding для вирівнювання vec2f після f32 (до 16 байт)
    _padding1: f32,
    _padding2: f32,
    _padding3: f32,
    gravity: vec2f,      // Сила гравітації (наприклад, vec2f(0.0, -0.05))
    // Додатковий padding, якщо потрібно
     _padding4: f32,
     _padding5: f32,
    screen_size: vec2f, // Розмір екрану для перевірки меж
     _padding6: f32,
     _padding7: f32,
};

// --- Bindings для Обчислювального Шейдера ---
@group(0) @binding(0) var<storage, read> particles_in: array<Particle>;     // Вхідний стан частинок
@group(0) @binding(1) var<storage, read_write> particles_out: array<Particle>; // Вихідний (оновлений) стан
@group(0) @binding(2) var<uniform> uSimParams: SimParams;                  // Параметри симуляції (dt, gravity)

// --- Обчислювальний Шейдер: Оновлення Частинок ---
@compute @workgroup_size(64) // Розмір робочої групи (має збігатися з JS)
fn cs_update_particles(@builtin(global_invocation_id) global_id: vec3<u32>) {
    let index = global_id.x;
    let num_particles = arrayLength(&particles_in);

    // Захист від виходу за межі масиву
    if (index >= num_particles) {
        return;
    }

    // Читаємо стан поточної частинки
    var p_in = particles_in[index];

    let dt = uSimParams.delta_time;
    var pos = p_in.position.xy;
    var vel = p_in.velocity.xy;
    var lifetime = p_in.velocity.z; // Використовуємо .z компоненту швидкості для lifetime

    // Оновлюємо час життя
    lifetime = lifetime - dt;

    // Якщо час життя вичерпано або частинка вилетіла за межі
    // (проста перевірка по Y), перезапускаємо її зверху.
    if (lifetime <= 0.0 || pos.y < -1.1) { // -1.0 - нижня межа екрану
         // Позиція: зверху, випадково по X
        pos = vec2f( fract( f32(index) * 0.137 ) * 2.0 - 1.0, 1.1 );
        // Швидкість: трохи вниз, з випадковим горизонтальним компонентом
        vel = vec2f( (fract( f32(index) * 0.371 ) - 0.5) * 0.2 , -0.2 - fract(f32(index)*0.21)*0.3 );
        // Новий час життя (наприклад, 2-4 секунди)
        lifetime = 2.0 + fract( f32(index) * 0.731 ) * 2.0;
    } else {
        // Оновлюємо швидкість: застосовуємо гравітацію
        vel = vel + uSimParams.gravity * dt;
        // Оновлюємо позицію: стара позиція + швидкість * час
        pos = pos + vel * dt;

        // Проста перевірка меж по X (відбиття)
        if (pos.x < -1.0 || pos.x > 1.0) {
            vel.x = -vel.x * 0.8; // Зменшуємо швидкість при відбитті
            pos.x = clamp(pos.x, -1.0, 1.0);
        }
    }

    // Записуємо оновлений стан у вихідний буфер
    particles_out[index].position = vec4f(pos, 0.0, 0.0);
    particles_out[index].velocity = vec4f(vel, lifetime, 0.0);
}


// --- Шейдери для Візуалізації Частинок (як Точок) ---

// Bindings для Шейдера Візуалізації (використовуємо іншу групу, напр. @group(0))
// Читаємо з того ж буфера, куди писав обчислювальний шейдер
@group(0) @binding(0) var<storage, read> particle_buffer: array<Particle>;

// Вершинний Шейдер Візуалізації
// Не використовує буфери вершин, отримує позицію з storage буфера за індексом екземпляра
@vertex
fn vs_render_particles(@builtin(instance_index) instance_idx : u32) -> @builtin(position) vec4f {
    let p = particle_buffer[instance_idx];
    // Повертаємо позицію частинки для візуалізації
    return vec4f(p.position.xy, 0.0, 1.0);
}

// Фрагментний Шейдер Візуалізації
// Просто повертає фіксований колір для точки
@fragment
fn fs_render_particles() -> @location(0) vec4f {
    // Напівпрозорий білий колір
    return vec4f(0.9, 0.9, 1.0, 0.7);
}
