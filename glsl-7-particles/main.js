// === Додано визначення допоміжних функцій ===

function displayError(message, errorObject) {
    const errorDiv = document.getElementById('error-message');
    const infoDiv = document.getElementById('info');
    const fullMessage = errorObject ? `${message}: ${errorObject}` : message;
    if (errorDiv) {
        errorDiv.textContent = `Помилка WebGL: ${fullMessage}`;
        errorDiv.style.display = 'block';
    }
    if (infoDiv) {
        infoDiv.textContent = 'Помилка!';
    }
    console.error(`Помилка WebGL: ${message}`, errorObject || '');
}

function updateInfo(message) {
    const infoDiv = document.getElementById('info');
    if (infoDiv) {
        infoDiv.textContent = message;
    }
}

async function loadFile(url) {
    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status} - ${response.statusText}`);
        }
        return await response.text();
    } catch (err) {
        throw new Error(`Помилка мережі при завантаженні '${url}': ${err.message}`);
    }
}

function createShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const info = gl.getShaderInfoLog(shader);
        const typeString = type === gl.VERTEX_SHADER ? 'VERTEX' : 'FRAGMENT';
        gl.deleteShader(shader);
        throw new Error(`Помилка компіляції ${typeString} шейдера:\n${info}`);
    }
    return shader;
}

// Оновлена функція createProgram, що враховує transformFeedbackVaryings
function createProgram(gl, vertexShader, fragmentShader, transformFeedbackVaryings = null) {
    const program = gl.createProgram();
    gl.attachShader(program, vertexShader);
    // Фрагментний шейдер може бути null (для програм тільки з VS або TF)
    if (fragmentShader) {
        gl.attachShader(program, fragmentShader);
    }

    // Налаштування Transform Feedback ПЕРЕД лінкуванням
    if (transformFeedbackVaryings && transformFeedbackVaryings.length > 0) {
        gl.transformFeedbackVaryings(program, transformFeedbackVaryings, gl.INTERLEAVED_ATTRIBS);
        console.log('Встановлено Transform Feedback varyings:', transformFeedbackVaryings);
    }

    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const info = gl.getProgramInfoLog(program);
        gl.deleteProgram(program);
        throw new Error(`Помилка лінкування програми:\n${info}`);
    }
    return program;
}

// --- Основна Асинхронна Функція ---
async function main() {
    updateInfo('Ініціалізація WebGL 2...');
    // 1. Ініціалізація WebGL
    const canvas = document.getElementById('webgl-canvas');
    const gl = canvas.getContext('webgl2', {antialias: false});
    if (!gl) { displayError("WebGL 2 не підтримується."); return; }
    console.log("WebGL 2 контекст отримано.");

    // 2. Параметри Системи Частинок
    const NUM_PARTICLES = 150000;
    const PARTICLE_FLOATS = 2 + 2 + 1 + 1; // Pos(X,Y), Vel(X,Y), Lifetime(L), StartTime(S) = 6
    const PARTICLE_STRIDE_BYTES = PARTICLE_FLOATS * Float32Array.BYTES_PER_ELEMENT; // 24
    const TOTAL_PARTICLE_BUFFER_SIZE = NUM_PARTICLES * PARTICLE_STRIDE_BYTES;
    console.log(`Розмір буфера частинок: ${(TOTAL_PARTICLE_BUFFER_SIZE / 1024 / 1024).toFixed(2)} MB`);
    updateInfo(`Створення ${NUM_PARTICLES} частинок...`);


    // 3. Створення Буферів та Початкових Даних
    // --- Початкові Дані ---
    const initialParticleData = new Float32Array(NUM_PARTICLES * PARTICLE_FLOATS);
    // ===> Заповнення циклу генерації даних <===
    for (let i = 0; i < NUM_PARTICLES; ++i) {
        const offset = i * PARTICLE_FLOATS;
        // Початкова позиція (випадково по екрану)
        initialParticleData[offset] = Math.random() * 2 - 1; // pos.x (-1 to 1)
        initialParticleData[offset + 1] = Math.random() * 2 - 1; // pos.y (-1 to 1)
        // Початкова швидкість (випадково, переважно вниз)
        initialParticleData[offset + 2] = (Math.random() - 0.5) * 0.02; // vel.x
        initialParticleData[offset + 3] = (Math.random() - 0.5) * 0.02 - 0.01; // vel.y
        // Початковий час життя (випадково 1-5 секунд)
        initialParticleData[offset + 4] = 1.0 + Math.random() * 4.0; // lifetime
        // Початковий час старту (випадкова затримка 0-5 секунд)
        initialParticleData[offset + 5] = Math.random() * 5.0;      // startTime
    }
    // ===> Кінець заповнення циклу <===

    // --- Створення ДВОХ Буферів для пінг-понгу ---
    const particleBuffers = [gl.createBuffer(), gl.createBuffer()];
    if (!particleBuffers[0] || !particleBuffers[1]) { displayError("Не вдалося створити буфери частинок."); return; }

    gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffers[0]);
    gl.bufferData(gl.ARRAY_BUFFER, initialParticleData, gl.STREAM_DRAW); // STREAM_DRAW - часто оновлюється GPU, читається GPU
    gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffers[1]);
    gl.bufferData(gl.ARRAY_BUFFER, TOTAL_PARTICLE_BUFFER_SIZE, gl.STREAM_DRAW); // Другий поки порожній
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    updateInfo('Буфери створено.');


    // 4. Створення Шейдерів та Програм
    updateInfo('Створення шейдерів та програм...');
    let simulationProgram, renderProgram;
    try {
        // Завантажуємо шейдери
        const simVertexSource = await loadFile('simulation_vertex.glsl');
        const renderVertexSource = await loadFile('render_vertex.glsl');
        const renderFragmentSource = await loadFile('render_fragment.glsl');

        // Мінімальний фрагментний шейдер для програми симуляції
        const passthroughFragmentSource = `#version 300 es
            precision mediump float;
            out vec4 fragColor;
            void main() { fragColor = vec4(0); }
        `;

        // Компіляція
        const simVS = createShader(gl, gl.VERTEX_SHADER, simVertexSource);
        const passFS = createShader(gl, gl.FRAGMENT_SHADER, passthroughFragmentSource);
        const renderVS = createShader(gl, gl.VERTEX_SHADER, renderVertexSource);
        const renderFS = createShader(gl, gl.FRAGMENT_SHADER, renderFragmentSource);

        // Створення Програми Симуляції (з Transform Feedback)
        const feedbackVaryings = ['out_pos', 'out_vel', 'out_lifetime', 'out_startTime'];
        // Передаємо passFS (мінімальний фрагментний шейдер) - він потрібен для успішного лінкування
        simulationProgram = createProgram(gl, simVS, passFS, feedbackVaryings);

        // Створення Програми Візуалізації
        renderProgram = createProgram(gl, renderVS, renderFS);

        // Очистка шейдерів
        gl.deleteShader(simVS); gl.deleteShader(passFS);
        gl.deleteShader(renderVS); gl.deleteShader(renderFS);
        console.log("Програми симуляції та візуалізації створено.");

    } catch (error) { displayError("Помилка створення програм", error); return; }


    // --- Отримання Локацій Атрибутів та Uniforms ---
    // Симуляція (використовуємо явні локації з layout(location=...))
    const simAttribLocs = { pos: 0, vel: 1, lifetime: 2, startTime: 3 };
    const simUniformLocs = {
        deltaTime: gl.getUniformLocation(simulationProgram, 'u_deltaTime'),
        time: gl.getUniformLocation(simulationProgram, 'u_time'),
        gravity: gl.getUniformLocation(simulationProgram, 'u_gravity'),
    };
    // Візуалізація (використовуємо явну локацію 0 для позиції)
    const renderAttribLocs = { pos: 0 };
    const renderUniformLocs = { pointSize: gl.getUniformLocation(renderProgram, 'u_pointSize') };
    // Перевірка локацій uniforms... (пропущено)
    if (simUniformLocs.deltaTime === null || simUniformLocs.time === null || simUniformLocs.gravity === null || renderUniformLocs.pointSize === null) {
        displayError("Не вдалося отримати одну або більше локацій uniform."); return;
    }

    // 5. Налаштування VAO та Transform Feedback
    updateInfo('Налаштування VAO та Transform Feedback...');
    // --- Створення ДВОХ VAO ---
    const vaos = [gl.createVertexArray(), gl.createVertexArray()];
    if (!vaos[0] || !vaos[1]) { displayError("Не вдалося створити VAO."); return; }

    // Налаштування кожного VAO
    for (let i = 0; i < 2; ++i) {
        gl.bindVertexArray(vaos[i]);
        gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffers[i]); // Відповідний буфер

        // Атрибути для симуляції
        gl.enableVertexAttribArray(simAttribLocs.pos);
        gl.vertexAttribPointer(simAttribLocs.pos, 2, gl.FLOAT, false, PARTICLE_STRIDE_BYTES, 0 * 4);
        gl.enableVertexAttribArray(simAttribLocs.vel);
        gl.vertexAttribPointer(simAttribLocs.vel, 2, gl.FLOAT, false, PARTICLE_STRIDE_BYTES, 2 * 4);
        gl.enableVertexAttribArray(simAttribLocs.lifetime);
        gl.vertexAttribPointer(simAttribLocs.lifetime, 1, gl.FLOAT, false, PARTICLE_STRIDE_BYTES, 4 * 4);
        gl.enableVertexAttribArray(simAttribLocs.startTime);
        gl.vertexAttribPointer(simAttribLocs.startTime, 1, gl.FLOAT, false, PARTICLE_STRIDE_BYTES, 5 * 4);

        // Атрибут для візуалізації (тільки позиція)
        // Хоча локація 0 вже налаштована вище, це не завадить.
        // Важливо, щоб renderProgram очікував позицію саме на location 0.
        gl.enableVertexAttribArray(renderAttribLocs.pos);
        gl.vertexAttribPointer(renderAttribLocs.pos, 2, gl.FLOAT, false, PARTICLE_STRIDE_BYTES, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, null); // Відв'язуємо буфер
    }
    gl.bindVertexArray(null); // Відв'язуємо VAO
    console.log("VAO налаштовано.");

    // --- Створення Об'єкта Transform Feedback ---
    const transformFeedback = gl.createTransformFeedback();
    if (!transformFeedback) { displayError("Не вдалося створити Transform Feedback об'єкт."); return; }
    console.log("Transform Feedback об'єкт створено.");


    // 6. Цикл Анімації та Рендерингу
    updateInfo(`Запуск симуляції ${NUM_PARTICLES} частинок...`);
    let currentReadIndex = 0; // Починаємо читати з буфера A (індекс 0)
    let lastTime = performance.now();
    let totalTime = 0;

    // Налаштування стану рендерингу
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); // Для напівпрозорості
    gl.disable(gl.DEPTH_TEST); // Глибина не потрібна

    function frame(currentTime) {
        const now = currentTime;
        const deltaTime = Math.min(0.018, (now - lastTime) / 1000); // Обмежуємо dt, ~60fps
        lastTime = now;
        totalTime += deltaTime;

        const readIndex = currentReadIndex;
        const writeIndex = (currentReadIndex + 1) % 2; // Наступний буфер для запису

        // === Крок 1: Симуляція (Transform Feedback) ===
        gl.useProgram(simulationProgram);
        gl.uniform1f(simUniformLocs.deltaTime, deltaTime);
        gl.uniform1f(simUniformLocs.time, totalTime);
        gl.uniform2f(simUniformLocs.gravity, 0.0, -0.5); // Гравітація

        gl.bindVertexArray(vaos[readIndex]); // Читаємо з поточного буфера

        // Налаштування для ЗАПИСУ в Transform Feedback
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, transformFeedback);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, particleBuffers[writeIndex]); // Записуємо в інший буфер

        gl.enable(gl.RASTERIZER_DISCARD); // Вимикаємо растеризацію

        gl.beginTransformFeedback(gl.POINTS);
        gl.drawArrays(gl.POINTS, 0, NUM_PARTICLES); // Запускаємо симуляцію
        gl.endTransformFeedback();

        gl.disable(gl.RASTERIZER_DISCARD); // Вмикаємо растеризацію

        // Відв'язуємо TF ресурси
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
        // --------------------------------

        // === Крок 2: Візуалізація ===
        gl.useProgram(renderProgram);

        gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
        gl.clearColor(0.0, 0.0, 0.0, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        // Читаємо дані з буфера, в який щойно записали (writeIndex)
        gl.bindVertexArray(vaos[writeIndex]);

        gl.uniform1f(renderUniformLocs.pointSize, 1.5); // Розмір точки

        // Малюємо частинки
        gl.drawArrays(gl.POINTS, 0, NUM_PARTICLES);
        // --------------------------------

        // Готуємось до наступного кадру
        currentReadIndex = writeIndex; // Міняємо буфери місцями

        updateInfo(`Кадр. Час: ${totalTime.toFixed(1)}s`);
        requestAnimationFrame(frame);
    }

    // Запуск циклу
    requestAnimationFrame(frame);
}

// Запуск основної функції
main().catch(err => {
    console.error(err);
    displayError("Виникла критична помилка JavaScript", err);
});
