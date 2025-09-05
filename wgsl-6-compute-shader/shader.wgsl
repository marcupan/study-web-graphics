// --- Bindings for Storage Buffers ---
// @binding(0): Вхідний масив даних (тільки для читання)
@group(0) @binding(0) var<storage, read> input_data: array<f32>;
// @binding(1): Вихідний масив даних (для запису результатів)
@group(0) @binding(1) var<storage, read_write> output_data: array<f32>;

// --- Compute Shader Entry Point ---
// @compute вказує, що це обчислювальний шейдер.
// @workgroup_size(64) визначає, скільки потоків (invocations) буде в одній робочій групі.
// Розмір групи впливає на продуктивність та паралелізм. 64 - поширене значення.
@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) global_id: vec3<u32>) {
    // global_invocation_id - унікальний ідентифікатор для кожного потоку,
    // запущеного командою dispatchWorkgroups. Для 1D-задачі використовуємо .x
    let index = global_id.x;

    // --- Захист від виходу за межі масиву ---
    // Оскільки кількість запущених потоків може бути більшою за розмір масиву
    // (якщо розмір не ділиться націло на workgroup_size), потрібна перевірка.
    let array_len = arrayLength(&input_data); // Отримуємо розмір вхідного масиву
    if (index >= array_len) {
        return; // Потік завершує роботу, якщо його індекс за межами масиву
    }

    // --- Основна логіка обчислення ---
    // Множимо елемент вхідного масиву на 2.0 і записуємо в вихідний масив.
    output_data[index] = input_data[index] * 2.0;
}
