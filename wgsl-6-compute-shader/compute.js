// --- Функція для відображення статусу/помилок ---
function updateStatus(message, isError = false) {
    const statusDiv = document.getElementById('status');
    const errorDiv = document.getElementById('error-message');
    if (isError) {
        console.error(message);
        if (errorDiv) errorDiv.textContent = `Помилка: ${message}`;
        if (statusDiv) statusDiv.textContent = 'Виникла помилка.';
    } else {
        console.log(message);
        if (statusDiv) statusDiv.textContent = message;
        if (errorDiv) errorDiv.textContent = ''; // Очистити попередню помилку
    }
}

// --- Основна Асинхронна Функція ---
async function compute() {
    updateStatus('Перевірка підтримки WebGPU...');
    // 1. Ініціалізація WebGPU
    // -----------------------
    if (!navigator.gpu) {
        updateStatus('WebGPU не підтримується в цьому браузері.', true);
        throw new Error("WebGPU не підтримується.");
    }
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
        updateStatus('Не вдалося отримати GPU адаптер.', true);
        throw new Error("Не вдалося отримати адаптер.");
    }
    const device = await adapter.requestDevice();
    if (!device) {
        updateStatus('Не вдалося отримати логічний пристрій GPU.', true);
        throw new Error("Не вдалося отримати пристрій.");
    }
    updateStatus('WebGPU ініціалізовано.');

    // 2. Підготовка Даних та Буферів
    // -----------------------------
    updateStatus('Підготовка даних та буферів...');

    // Вхідні дані (приклад)
    const inputData = new Float32Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, /* ... можна додати більше */]);
    const DATA_SIZE = inputData.byteLength;
    console.log("Вхідні дані:", inputData);

    // --- Вхідний буфер (на GPU) ---
    const inputBuffer = device.createBuffer({
        label: 'Input Storage Buffer',
        size: DATA_SIZE,
        // STORAGE: Дозволяє шейдеру читати/писати (залежно від read/read_write в WGSL)
        // COPY_DST: Дозволяє копіювати дані В цей буфер з CPU (через writeBuffer)
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    // Копіюємо вхідні дані з CPU в GPU буфер
    device.queue.writeBuffer(inputBuffer, 0, inputData);

    // --- Вихідний буфер (на GPU) ---
    const outputBuffer = device.createBuffer({
        label: 'Output Storage Buffer',
        size: DATA_SIZE,
        // STORAGE: Шейдер буде писати сюди
        // COPY_SRC: Дозволяє копіювати дані З цього буфера (наприклад, в інший буфер для читання CPU)
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    });

    // --- Staging буфер (на CPU/GPU) ---
    // Використовується для передачі даних з GPU назад на CPU
    const stagingBuffer = device.createBuffer({
        label: 'Staging Buffer (for reading results)',
        size: DATA_SIZE,
        // MAP_READ: Дозволяє CPU читати дані з цього буфера (після копіювання з outputBuffer)
        // COPY_DST: Дозволяє копіювати дані В цей буфер (з outputBuffer)
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });

    updateStatus('Буфери створено.');

    // 3. Завантаження та Налаштування Шейдера/Конвеєра
    // -----------------------------------------------
    updateStatus('Завантаження та компіляція шейдера...');
    let shaderCode;
    try {
        const response = await fetch('shader.wgsl');
        if (!response.ok) {
            throw new Error(`HTTP помилка! статус: ${response.status}`);
        }
        shaderCode = await response.text();
    } catch (err) {
        updateStatus(`Помилка завантаження шейдера: ${err.message}`, true);
        throw err;
    }

    const shaderModule = device.createShaderModule({
        label: 'Обчислювальний шейдер множення',
        code: shaderCode,
    });
    updateStatus('Шейдер скомпільовано.');

    // --- Bind Group Layout та Bind Group ---
    // Описуємо ресурси, які використовує шейдер (@group(0))
    const bindGroupLayout = device.createBindGroupLayout({
        label: 'Compute Bind Group Layout',
        entries: [
            { // Вхідний буфер
                binding: 0, // Відповідає @binding(0) в WGSL
                visibility: GPUShaderStage.COMPUTE, // Доступний тільки для обчислювального шейдера
                buffer: {type: 'read-only-storage'} // Тип буфера (тільки читання)
            },
            { // Вихідний буфер
                binding: 1, // Відповідає @binding(1) в WGSL
                visibility: GPUShaderStage.COMPUTE,
                buffer: {type: 'storage'} // Тип буфера (для запису)
            }
        ]
    });

    // Створюємо Bind Group, зв'язуючи конкретні буфери з layout'ом
    const bindGroup = device.createBindGroup({
        label: 'Compute Bind Group',
        layout: bindGroupLayout,
        entries: [
            {binding: 0, resource: {buffer: inputBuffer}},
            {binding: 1, resource: {buffer: outputBuffer}}
        ]
    });

    // --- Pipeline Layout та Compute Pipeline ---
    const pipelineLayout = device.createPipelineLayout({
        label: 'Compute Pipeline Layout',
        bindGroupLayouts: [bindGroupLayout]
    });

    const computePipeline = device.createComputePipeline({
        label: 'Compute Pipeline',
        layout: pipelineLayout,
        compute: { // Налаштування обчислювального етапу
            module: shaderModule,
            entryPoint: 'cs_main', // Назва функції в WGSL
        }
    });
    updateStatus('Конвеєр обчислень створено.');

    // 4. Виконання Обчислень та Отримання Результатів
    // ------------------------------------------------
    updateStatus('Запуск обчислень на GPU...');

    // Створюємо кодувальник команд
    const commandEncoder = device.createCommandEncoder({label: 'Compute Command Encoder'});

    // Починаємо прохід обчислень (Compute Pass)
    const passEncoder = commandEncoder.beginComputePass({label: 'Compute Pass'});

    // Встановлюємо конвеєр та прив'язуємо ресурси
    passEncoder.setPipeline(computePipeline);
    passEncoder.setBindGroup(0, bindGroup); // 0 - індекс групи (@group(0))

    // --- Запуск обчислень (Dispatch) ---
    // Розраховуємо, скільки робочих груп потрібно запустити.
    // Розмір групи в WGSL - @workgroup_size(64).
    // Нам потрібно покрити всі елементи масиву inputData.
    const workgroupSize = 64; // Має співпадати з @workgroup_size в WGSL!
    const numWorkgroups = Math.ceil(inputData.length / workgroupSize);

    // dispatchWorkgroups(X, Y, Z) - запускає X*Y*Z робочих груп.
    // Для 1D-задачі нам потрібен лише X.
    passEncoder.dispatchWorkgroups(numWorkgroups);

    // Завершуємо прохід обчислень
    passEncoder.end();

    // --- Копіювання результату з вихідного буфера в staging буфер ---
    // Це потрібно, щоб потім прочитати дані на CPU
    commandEncoder.copyBufferToBuffer(
        outputBuffer,   // Джерело (де результати після GPU)
        0,              // Зміщення в джерелі
        stagingBuffer,  // Призначення (буфер для читання CPU)
        0,              // Зміщення в призначенні
        DATA_SIZE       // Кількість байт для копіювання
    );

    // Завершуємо запис команд і відправляємо їх на виконання
    const commandBuffer = commandEncoder.finish();
    device.queue.submit([commandBuffer]);

    updateStatus('Обчислення завершено. Очікування результатів...');

    // 5. Читання Результатів з GPU
    // -----------------------------
    // Асинхронно "мапимо" staging буфер, щоб отримати доступ до нього з CPU
    await stagingBuffer.mapAsync(GPUMapMode.READ, 0, DATA_SIZE);

    // Отримуємо доступ до даних в замапленому буфері
    const mappedRange = stagingBuffer.getMappedRange(0, DATA_SIZE);

    // Створюємо копію даних з GPU-буфера в звичайний JavaScript масив
    // Важливо зробити копію, бо після unmap() доступ до mappedRange зникне!
    const resultsData = new Float32Array(mappedRange.slice(0));

    // "Розмаплюємо" буфер (звільняємо його для GPU)
    stagingBuffer.unmap();

    updateStatus('Результати отримано з GPU.');
    console.log("Вихідні дані (після множення на 2.0):", resultsData);

    // Можна додати порівняння з очікуваним результатом для перевірки
    let allCorrect = true;
    for (let i = 0; i < inputData.length; i++) {
        if (Math.abs(resultsData[i] - inputData[i] * 2.0) > 0.0001) {
            console.error(`Помилка! Елемент ${i}: очікувалось ${inputData[i] * 2.0}, отримано ${resultsData[i]}`);
            allCorrect = false;
            break;
        }
    }
    if (allCorrect) {
        updateStatus('Результати коректні!');
        console.log("Результати коректні!");
    } else {
        updateStatus('Виявлено помилки в результатах!', true);
    }

    // Очищення ресурсів (в реальному додатку це важливо)
    inputBuffer.destroy();
    outputBuffer.destroy();
    stagingBuffer.destroy();
    // pipeline, layout, etc. - теж можна очищати, якщо вони більше не потрібні

}

// Запускаємо основну функцію
compute().catch(err => {
    updateStatus(err.message, true);
});
