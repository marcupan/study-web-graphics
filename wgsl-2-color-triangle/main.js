// Код main.js залишається таким самим, як у попередньому прикладі.
// Він завантажить оновлений shader.wgsl, створить конвеєр
// (WebGPU автоматично розпізнає зв'язок між @location(0) у VS та FS)
// і намалює трикутник з інтерпольованими кольорами.

// --- Функція для відображення помилок ---
function displayError(message) {
    const errorDiv = document.getElementById('error-message');
    if (errorDiv) {
        errorDiv.textContent = `Помилка WebGPU: ${message}. Переконайтесь, що ваш браузер оновлено, WebGPU увімкнено, та ви запускаєте код через локальний веб-сервер.`;
        errorDiv.style.display = 'block';
    }
    console.error(message); // Також виводимо в консоль
}

// --- Основна Асинхронна Функція ---
async function main() {
    // 1. Отримання доступу до GPU та налаштування Canvas
    // (Код ідентичний попередньому прикладу)
    if (!navigator.gpu) {
        throw new Error("WebGPU не підтримується в цьому браузері.");
    }
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
        throw new Error("Не вдалося отримати GPU адаптер.");
    }
    const device = await adapter.requestDevice();
    if (!device) {
        throw new Error("Не вдалося отримати логічний пристрій GPU.");
    }
    const canvas = document.getElementById('webgpu-canvas');
    if (!canvas) {
        throw new Error("Не знайдено Canvas елемент.");
    }
    const context = canvas.getContext('webgpu');
    if (!context) {
        throw new Error("Не вдалося отримати WebGPU контекст для Canvas.");
    }
    const presentationFormat = navigator.gpu.getPreferredCanvasFormat();
    context.configure({
        device: device,
        format: presentationFormat,
        alphaMode: 'opaque'
    });


    // 2. Завантаження та компіляція WGSL Шейдерів
    // (Код ідентичний попередньому прикладу, завантажить новий shader.wgsl)
    let shaderCode;
    try {
        const response = await fetch('shader.wgsl'); // Завантажить оновлений шейдер
        if (!response.ok) {
            throw new Error(`Не вдалося завантажити shader.wgsl: ${response.statusText}`);
        }
        shaderCode = await response.text();
    } catch (err) {
        throw new Error(`Помилка завантаження шейдера: ${err.message}`);
    }

    const shaderModule = device.createShaderModule({
        label: 'Кольоровий шейдер трикутника (з файлу)', // Оновлено label
        code: shaderCode
    });

    // 3. Створення Конвеєра Візуалізації (Render Pipeline)
    // (Код ідентичний попередньому прикладу. WebGPU розпізнає зв'язок через @location)
    const pipeline = device.createRenderPipeline({
        label: 'Кольоровий конвеєр візуалізації', // Оновлено label
        layout: 'auto',
        vertex: {
            module: shaderModule,
            entryPoint: 'vs_main',
            // buffers: [] // Все ще не використовуємо буфери вершин в JS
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
    // (Код ідентичний попередньому прикладу)
    function frame() {
        let canvasTexture;
        try {
            canvasTexture = context.getCurrentTexture();
        } catch (err) {
            console.warn("Не вдалося отримати поточну текстуру Canvas (можливо, контекст втрачено):", err);
            return;
        }
        const textureView = canvasTexture.createView();
        const commandEncoder = device.createCommandEncoder({
            label: 'Кодувальник команд для кольорового трикутника' // Оновлено label
        });
        const renderPassDescriptor = {
            label: 'Прохід рендерингу кольорового трикутника', // Оновлено label
            colorAttachments: [{
                view: textureView,
                loadOp: 'clear',
                clearValue: {r: 0.0, g: 0.0, b: 0.0, a: 1.0},
                storeOp: 'store'
            }],
        };
        const passEncoder = commandEncoder.beginRenderPass(renderPassDescriptor);
        passEncoder.setPipeline(pipeline);
        passEncoder.draw(3, 1, 0, 0); // Малюємо так само 3 вершини
        passEncoder.end();
        const commandBuffer = commandEncoder.finish();
        device.queue.submit([commandBuffer]);

        console.log("Кольоровий трикутник намальовано!");
    }

    // Запускаємо малювання першого кадру
    frame();

}

// Запускаємо основну асинхронну функцію та ловимо можливі помилки
main().catch(err => {
    displayError(err.message);
});
