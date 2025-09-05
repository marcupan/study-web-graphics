// === Додано визначення допоміжних функцій ===
function displayError(message, errorObject) {
    const errorDiv = document.getElementById('error-message');
    const infoDiv = document.getElementById('info');
    const fullMessage = errorObject ? `${message}: ${errorObject}` : message;
    if (errorDiv) {
        errorDiv.textContent = `Помилка WebGPU: ${fullMessage}`;
        errorDiv.style.display = 'block';
    }
    if (infoDiv) {
        infoDiv.textContent = 'Помилка!';
    }
    console.error(`Помилка WebGPU: ${message}`, errorObject || '');
}

function updateInfo(message) {
    const infoDiv = document.getElementById('info');
    if (infoDiv) infoDiv.textContent = message;
}

async function loadFile(url) {
    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Не вдалося завантажити файл '${url}': HTTP ${response.status} - ${response.statusText}`);
        }
        return await response.text();
    } catch (err) {
        throw new Error(`Помилка мережі при завантаженні '${url}': ${err.message}`);
    }
}

// === Кінець допоміжних функцій ===


// --- Основна Асинхронна Функція ---
async function main() {
    updateInfo('Ініціалізація WebGPU...');
    // 1. Ініціалізація WebGPU
    if (!navigator.gpu) {
        throw new Error("WebGPU не підтримується.");
    }
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
        throw new Error("Не вдалося отримати адаптер.");
    }
    const requiredLimits = {maxStorageBufferBindingSize: (adapter.limits.maxStorageBufferBindingSize || 0)};
    const device = await adapter.requestDevice({requiredLimits});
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
    context.configure({device: device, format: presentationFormat, alphaMode: 'premultiplied'});
    updateInfo('WebGPU ініціалізовано.');

    // 2. Параметри Системи Частинок
    const NUM_PARTICLES = 100000; // Або менше, якщо були проблеми з лімітом
    const PARTICLE_STRUCT_SIZE_FLOATS = 4 + 4; // 8
    const PARTICLE_STRUCT_SIZE_BYTES = PARTICLE_STRUCT_SIZE_FLOATS * Float32Array.BYTES_PER_ELEMENT; // 32
    const TOTAL_PARTICLE_BUFFER_SIZE = NUM_PARTICLES * PARTICLE_STRUCT_SIZE_BYTES;
    const WORKGROUP_SIZE = 64;
    if (TOTAL_PARTICLE_BUFFER_SIZE > device.limits.maxStorageBufferBindingSize) {
        throw new Error(`Розмір буфера (${TOTAL_PARTICLE_BUFFER_SIZE}) перевищує ліміт (${device.limits.maxStorageBufferBindingSize}). Зменште NUM_PARTICLES.`);
    }
    updateInfo(`Створення ${NUM_PARTICLES} частинок...`);

    // 3. Створення Буферів
    // --- Початкові Дані ---
    const initialParticleData = new Float32Array(NUM_PARTICLES * PARTICLE_STRUCT_SIZE_FLOATS);
    // ===> Додано цикл генерації даних <===
    for (let i = 0; i < NUM_PARTICLES; ++i) {
        const offset = i * PARTICLE_STRUCT_SIZE_FLOATS;
        initialParticleData[offset + 0] = Math.random() * 2 - 1; // pos.x
        initialParticleData[offset + 1] = Math.random() * 2 - 1; // pos.y
        initialParticleData[offset + 2] = 0; // pos.z
        initialParticleData[offset + 3] = 0; // pos.w
        initialParticleData[offset + 4] = (Math.random() - 0.5) * 0.1; // vel.x
        initialParticleData[offset + 5] = (Math.random() - 0.5) * 0.1 - 0.05; // vel.y
        initialParticleData[offset + 6] = 1.0 + Math.random() * 4.0; // lifetime (vel.z)
        initialParticleData[offset + 7] = 0; // vel.w
    }
    // ===> Кінець циклу генерації <===

    // --- GPU Буфери (Ping-Pong) ---
    const particleBuffers = [device.createBuffer({
        label: 'Particle Buffer A',
        size: TOTAL_PARTICLE_BUFFER_SIZE,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.VERTEX
    }), device.createBuffer({
        label: 'Particle Buffer B',
        size: TOTAL_PARTICLE_BUFFER_SIZE,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.VERTEX
    })]; // Видалено COPY_SRC, бо не читаємо назад на CPU
    device.queue.writeBuffer(particleBuffers[0], 0, initialParticleData);

    // --- Uniform Буфер Параметрів ---
    const simParamsBufferSize = (4 + 4 + 4) * Float32Array.BYTES_PER_ELEMENT; // 48 байт
    const simParamsBuffer = device.createBuffer({
        label: 'Simulation Params Buffer',
        size: simParamsBufferSize,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const initialSimParams = new Float32Array(simParamsBufferSize / 4); // 12 floats
    initialSimParams[0] = 0.0; /* delta_time */
    initialSimParams[1] = 0;
    initialSimParams[2] = 0;
    initialSimParams[3] = 0; // Padding
    initialSimParams[4] = 0.0; /* gravity.x */
    initialSimParams[5] = -0.5; /* gravity.y */
    initialSimParams[6] = 0;
    initialSimParams[7] = 0; // Padding
    initialSimParams[8] = canvas.width; /* screen_size.x */
    initialSimParams[9] = canvas.height; /* screen_size.y */
    initialSimParams[10] = 0;
    initialSimParams[11] = 0; // Padding
    device.queue.writeBuffer(simParamsBuffer, 0, initialSimParams);
    updateInfo('Буфери створено.');

    // 4. Завантаження Шейдерів та Створення Конвеєрів
    updateInfo('Завантаження та компіляція шейдерів...');
    let shaderCode;
    try {
        shaderCode = await loadFile('shader.wgsl');
    } // !!! Переконайтесь, що файл існує та містить виправлену версію з @group(0) !!!
    catch (err) {
        throw new Error(`Помилка завантаження шейдера: ${err.message}`);
    }
    const shaderModule = device.createShaderModule({label: 'Particle Shader Module', code: shaderCode});
    updateInfo('Шейдери скомпільовано.');

    // --- Обчислювальний Конвеєр ---
    const computeBindGroupLayout = device.createBindGroupLayout({
        label: 'Compute BGL',
        entries: [{binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: {type: 'read-only-storage'}}, {
            binding: 1,
            visibility: GPUShaderStage.COMPUTE,
            buffer: {type: 'storage'}
        }, {binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: {type: 'uniform'}}]
    });
    const computeBindGroups = [device.createBindGroup({
        label: 'Compute Bind Group A->B',
        layout: computeBindGroupLayout,
        entries: [{binding: 0, resource: {buffer: particleBuffers[0]}}, {
            binding: 1,
            resource: {buffer: particleBuffers[1]}
        }, {binding: 2, resource: {buffer: simParamsBuffer}},]
    }), device.createBindGroup({
        label: 'Compute Bind Group B->A',
        layout: computeBindGroupLayout,
        entries: [{binding: 0, resource: {buffer: particleBuffers[1]}}, {
            binding: 1,
            resource: {buffer: particleBuffers[0]}
        }, {binding: 2, resource: {buffer: simParamsBuffer}},]
    })];
    const computePipelineLayout = device.createPipelineLayout({
        label: 'Compute Pipeline Layout',
        bindGroupLayouts: [computeBindGroupLayout]
    });
    const computePipeline = device.createComputePipeline({
        label: 'Particle Compute Pipeline',
        layout: computePipelineLayout,
        compute: {module: shaderModule, entryPoint: 'cs_update_particles'}
    });

    // --- Конвеєр Візуалізації ---
    // Тепер цей layout відповідає @group(0) у виправленому vs_render_particles
    const renderBindGroupLayout = device.createBindGroupLayout({
        label: 'Render BGL',
        entries: [{binding: 0, visibility: GPUShaderStage.VERTEX, buffer: {type: 'read-only-storage'}}]
    });
    const renderBindGroups = [device.createBindGroup({
        label: 'Render Bind Group A',
        layout: renderBindGroupLayout,
        entries: [{binding: 0, resource: {buffer: particleBuffers[0]}}]
    }), device.createBindGroup({
        label: 'Render Bind Group B',
        layout: renderBindGroupLayout,
        entries: [{binding: 0, resource: {buffer: particleBuffers[1]}}]
    })];
    // Макет конвеєра тепер коректно використовує renderBindGroupLayout для групи 0
    const renderPipelineLayout = device.createPipelineLayout({
        label: 'Render Pipeline Layout',
        bindGroupLayouts: [renderBindGroupLayout]
    });
    const renderPipeline = device.createRenderPipeline({
        label: 'Particle Render Pipeline', layout: renderPipelineLayout,
        vertex: {module: shaderModule, entryPoint: 'vs_render_particles'},
        fragment: {
            module: shaderModule,
            entryPoint: 'fs_render_particles',
            targets: [{
                format: presentationFormat,
                blend: {
                    color: {srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add',},
                    alpha: {srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add',},
                },
            }]
        },
        primitive: {topology: 'point-list'},
    });
    updateInfo(`Конвеєри створено.`);

    // 5. Цикл Анімації
    let frameCount = 0;
    let lastTime = performance.now();

    function frame(currentTime) {
        const now = currentTime;
        const deltaTime = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;

        // Оновлюємо тільки deltaTime (інші параметри статичні в цьому прикладі)
        // Використовуємо Float32Array для запису лише першого float (1*4 байти)
        const simParamsDtData = new Float32Array([deltaTime]);
        device.queue.writeBuffer(simParamsBuffer, 0, simParamsDtData); // Offset 0, size 4

        const currentReadIndex = frameCount % 2;
        const currentWriteIndex = (frameCount + 1) % 2;

        const commandEncoder = device.createCommandEncoder({label: 'Particle Command Encoder'});

        // --- Прохід Обчислень ---
        const passCompute = commandEncoder.beginComputePass({label: 'Particle Compute Pass'});
        passCompute.setPipeline(computePipeline);
        passCompute.setBindGroup(0, computeBindGroups[currentReadIndex]); // Використовуємо відповідну групу
        const numWorkgroups = Math.ceil(NUM_PARTICLES / WORKGROUP_SIZE);
        passCompute.dispatchWorkgroups(numWorkgroups);
        passCompute.end();

        // --- Прохід Візуалізації ---
        let canvasTextureView;
        try {
            canvasTextureView = context.getCurrentTexture().createView();
        } catch (err) {
            console.warn("Не вдалося отримати текстуру Canvas:", err);
            requestAnimationFrame(frame);
            return;
        }

        const passRender = commandEncoder.beginRenderPass({
            label: 'Particle Render Pass',
            colorAttachments: [{
                view: canvasTextureView,
                loadOp: 'clear',
                clearValue: {r: 0.0, g: 0.0, b: 0.0, a: 1.0},
                storeOp: 'store',
            }],
        });
        passRender.setPipeline(renderPipeline);
        // Тепер прив'язуємо renderBindGroup до групи 0, як очікує конвеєр
        passRender.setBindGroup(0, renderBindGroups[currentWriteIndex]);
        passRender.draw(1, NUM_PARTICLES, 0, 0); // Малюємо точки
        passRender.end();

        device.queue.submit([commandEncoder.finish()]);

        frameCount++;
        updateInfo(`Кадр: ${frameCount}, Час кадру: ${deltaTime.toFixed(4)}s`);
        requestAnimationFrame(frame);
    }

    // Запускаємо цикл анімації
    requestAnimationFrame(frame);
}

// Запуск основної функції
main().catch(err => {
    console.error(err);
    displayError(err.message, err); // Передаємо об'єкт помилки для детальнішого логу
});
