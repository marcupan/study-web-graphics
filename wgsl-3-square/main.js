// --- Функція для відображення помилок ---
function displayError(message) {
    const errorDiv = document.getElementById('error-message');
    if (errorDiv) {
        errorDiv.textContent = `Помилка WebGPU: ${message}. Переконайтесь, що ваш браузер оновлено, WebGPU увімкнено, та ви запускаєте код через локальний веб-сервер.`;
        errorDiv.style.display = 'block';
    }
    console.error(message);
}

// --- Основна Асинхронна Функція ---
async function main() {
    // 1. Отримання доступу до GPU та налаштування Canvas
    // (Без змін порівняно з попереднім прикладом)
    if (!navigator.gpu) {
        throw new Error("WebGPU не підтримується.");
    }
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
        throw new Error("Не вдалося отримати адаптер.");
    }
    const device = await adapter.requestDevice();
    if (!device) {
        throw new Error("Не вдалося отримати пристрій.");
    }
    const canvas = document.getElementById('webgpu-canvas');
    if (!canvas) {
        throw new Error("Не знайдено Canvas.");
    }
    const context = canvas.getContext('webgpu');
    if (!context) {
        throw new Error("Не вдалося отримати контекст.");
    }
    const presentationFormat = navigator.gpu.getPreferredCanvasFormat();
    context.configure({
        device: device,
        format: presentationFormat,
        alphaMode: 'opaque'
    });

    // 2. Завантаження та компіляція WGSL Шейдерів
    // (Без змін, завантажить оновлений shader.wgsl)
    let shaderCode;
    try {
        const response = await fetch('shader.wgsl');
        if (!response.ok) {
            throw new Error(`HTTP помилка! статус: ${response.status}`);
        }
        shaderCode = await response.text();
    } catch (err) {
        throw new Error(`Помилка завантаження шейдера: ${err.message}`);
    }

    const shaderModule = device.createShaderModule({
        label: 'Шейдер квадрата з Uniform кольором',
        code: shaderCode
    });

    // --- НОВЕ: Створення Uniform Буфера та даних ---
    // -----------------------------------------------

    // Дані кольору (наприклад, жовтий: R=1, G=1, B=0, A=1)
    // Потрібно передавати у вигляді типізованого масиву (Float32Array для vec4f)
    const colorData = new Float32Array([1.0, 1.0, 0.0, 1.0]); // RGBA

    // Створюємо буфер на GPU
    const colorUniformBuffer = device.createBuffer({
        label: 'Uniform буфер для кольору',
        size: colorData.byteLength, // Розмір буфера в байтах (4 * 4 = 16 байт для vec4f)
        // Usage:
        // UNIFORM - буфер буде використовуватися як uniform
        // COPY_DST - ми будемо копіювати дані В цей буфер з CPU
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    // Записуємо дані кольору в створений GPU буфер
    // Параметри: destinationBuffer, destinationOffset, sourceData, sourceOffset, size
    device.queue.writeBuffer(colorUniformBuffer, 0, colorData);

    // --- НОВЕ: Створення Bind Group Layout та Bind Group ---
    // -------------------------------------------------------
    // Bind Group Layout описує *структуру* очікуваних ресурсів (буферів, текстур)
    // для певної групи (@group) в шейдері.

    const bindGroupLayout = device.createBindGroupLayout({
        label: 'Layout групи прив\'язки для кольору',
        entries: [{
            binding: 0, // Відповідає @binding(0) в WGSL
            visibility: GPUShaderStage.FRAGMENT, // Шейдер, який має доступ (тут лише фрагментний)
            buffer: {
                type: 'uniform', // Тип буфера
            }
        }]
    });

    // Bind Group зв'язує *конкретні ресурси* (наш colorUniformBuffer)
    // з точками прив'язки (bindings), визначеними в Bind Group Layout.

    const bindGroup = device.createBindGroup({
        label: 'Група прив\'язки для кольору',
        layout: bindGroupLayout, // Використовуємо створений layout
        entries: [{
            binding: 0, // Відповідає binding: 0 в layout
            resource: {
                buffer: colorUniformBuffer // Прив'язуємо наш конкретний буфер
            }
        }]
    });

    // --- НОВЕ: Створення Pipeline Layout ---
    // ---------------------------------------
    // Pipeline Layout описує всі Bind Group Layouts, які використовує конвеєр.

    const pipelineLayout = device.createPipelineLayout({
        label: 'Layout конвеєра для квадрата',
        bindGroupLayouts: [bindGroupLayout] // Передаємо масив layout'ів (тут лише один)
    });


    // 3. Створення Конвеєра Візуалізації (Render Pipeline)
    // ----------------------------------------------------
    // Тепер використовуємо явний pipelineLayout замість 'auto'

    const pipeline = device.createRenderPipeline({
        label: 'Конвеєр для квадрата з Uniform кольором',
        layout: pipelineLayout, // <--- Змінено з 'auto'

        vertex: {
            module: shaderModule,
            entryPoint: 'vs_main',
            // buffers: [] // Не використовуємо буфери вершин
        },
        fragment: {
            module: shaderModule,
            entryPoint: 'fs_main',
            targets: [{
                format: presentationFormat
            }]
        },
        primitive: {
            topology: 'triangle-list',
        }
    });

    // 4. Цикл Рендерингу (Малювання Кадру)
    // --------------------------------------
    function frame() {
        let canvasTexture;
        try {
            canvasTexture = context.getCurrentTexture();
        } catch (err) {
            console.warn("Не вдалося отримати поточну текстуру Canvas:", err);
            return;
        }
        const textureView = canvasTexture.createView();
        const commandEncoder = device.createCommandEncoder({label: 'Кодувальник команд'});
        const renderPassDescriptor = {
            label: 'Прохід рендерингу квадрата',
            colorAttachments: [{
                view: textureView,
                loadOp: 'clear',
                clearValue: {r: 0.0, g: 0.0, b: 0.0, a: 1.0},
                storeOp: 'store'
            }],
        };
        const passEncoder = commandEncoder.beginRenderPass(renderPassDescriptor);

        // Встановлюємо конвеєр
        passEncoder.setPipeline(pipeline);

        // --- НОВЕ: Встановлюємо Bind Group ---
        // Перед командою draw потрібно прив'язати ресурси (наш колір)
        // 0 - індекс групи, відповідає @group(0) в WGSL
        passEncoder.setBindGroup(0, bindGroup);

        // Команда Малювання!
        // Тепер малюємо 6 вершин (2 трикутники) для квадрата
        passEncoder.draw(6, 1, 0, 0); // <--- Змінено з 3 на 6

        // Завершуємо прохід рендерингу
        passEncoder.end();
        const commandBuffer = commandEncoder.finish();
        device.queue.submit([commandBuffer]);

        console.log("Квадрат з uniform кольором намальовано!");
    }

    // Запускаємо малювання першого кадру
    frame();
}

// Запускаємо основну асинхронну функцію
main().catch(err => {
    displayError(err.message);
});
