const { mat4, mat3, vec3 } = glMatrix; // Використовуємо gl-matrix

// --- Допоміжні функції ---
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
    if (infoDiv) infoDiv.textContent = message;
}

// Функція для завантаження файлу (напр., шейдера)
async function loadFile(url) {
    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Не вдалося завантажити файл '${url}': ${response.statusText}`);
        }
        return await response.text();
    } catch (err) {
        throw new Error(`Помилка мережі при завантаженні '${url}': ${err.message}`);
    }
}

// --- Нова допоміжна функція для завантаження зображення ---
async function loadImage(url) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = (err) => reject(new Error(`Не вдалося завантажити зображення: ${url}. Помилка: ${err}`));
        // Якщо запускаєте локально без сервера, CORS може блокувати зображення з інших доменів.
        // img.crossOrigin = "anonymous"; // Спробуйте це, якщо є проблеми з CORS
        img.src = url;
    });
}

// Функція компіляції шейдера
function compileShader(gl, source, type) {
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

// Функція створення та лінкування програми
function createProgram(gl, vertexShader, fragmentShader) {
    const program = gl.createProgram();
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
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
    // 1. Отримання Canvas та Контексту WebGL 2 (з буфером глибини!)
    const canvas = document.getElementById('webgl-canvas');
    const gl = canvas.getContext('webgl2', { depth: true }); // Запитуємо буфер глибини
    if (!gl) { displayError("WebGL 2 не підтримується або не вдалося створити контекст з буфером глибини."); return; }
    console.log("WebGL 2 контекст отримано.");

    // 2. Завантаження Ресурсів
    updateInfo('Завантаження ресурсів...');
    let vertexShaderSource, fragmentShaderSource, textureImage;
    try {
        [vertexShaderSource, fragmentShaderSource, textureImage] = await Promise.all([
            loadFile('vertex.glsl'), // Новий VS
            loadFile('fragment.glsl'),// Новий FS
            loadImage('texture.png') // !!! Переконайтесь, що файл існує !!!
        ]);
        console.log("Шейдери та зображення завантажено.");
    } catch (error) { displayError("Не вдалося завантажити ресурси", error); return; }

    // 3. Компіляція Шейдерів та Створення Програми
    updateInfo('Компіляція шейдерів...');
    let vertexShader, fragmentShader, program;
    try { // ... (як раніше) ...
        vertexShader = compileShader(gl, vertexShaderSource, gl.VERTEX_SHADER);
        fragmentShader = compileShader(gl, fragmentShaderSource, gl.FRAGMENT_SHADER);
        program = createProgram(gl, vertexShader, fragmentShader);
        console.log("Програму WebGL створено.");
    } catch (error) { displayError("Помилка ініціалізації програми", error); return;
    } finally { if (vertexShader) gl.deleteShader(vertexShader); if (fragmentShader) gl.deleteShader(fragmentShader); }

    // 4. Створення Буфера Вершин (Pos<vec3> + UV<vec2> + Normal<vec3>)
    updateInfo('Створення буфера вершин (з нормалями)...');
    // X, Y, Z,   U, V,   NX, NY, NZ (Нормаль [0,0,1] для всіх вершин квадрата)
    const vertexData = new Float32Array([
        // Трикутник 1
        -0.5,  0.5, 0.0,   0.0, 0.0,   0.0, 0.0, 1.0,
        -0.5, -0.5, 0.0,   0.0, 1.0,   0.0, 0.0, 1.0,
        0.5,  0.5, 0.0,   1.0, 0.0,   0.0, 0.0, 1.0,
        // Трикутник 2
        -0.5, -0.5, 0.0,   0.0, 1.0,   0.0, 0.0, 1.0,
        0.5, -0.5, 0.0,   1.0, 1.0,   0.0, 0.0, 1.0,
        0.5,  0.5, 0.0,   1.0, 0.0,   0.0, 0.0, 1.0
    ]);
    const BYTES_PER_FLOAT = 4;
    const POSITION_COMPONENTS = 3;
    const TEXCOORD_COMPONENTS = 2;
    const NORMAL_COMPONENTS = 3;
    const FLOATS_PER_VERTEX = POSITION_COMPONENTS + TEXCOORD_COMPONENTS + NORMAL_COMPONENTS; // 8
    const VERTEX_STRIDE_BYTES = FLOATS_PER_VERTEX * BYTES_PER_FLOAT; // 32 байти

    const vertexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertexData, gl.STATIC_DRAW);
    console.log("Дані вершин (з нормалями) завантажено.");

    // 5. Налаштування Атрибутів та Отримання Локацій Uniform
    updateInfo('Налаштування атрибутів (VAO) та uniforms...');
    // Локації атрибутів (використовуємо явні з layout)
    const positionAttribLoc = 0;
    const texcoordAttribLoc = 1;
    const normalAttribLoc = 2;
    // Локації Uniforms
    const modelMatrixLoc = gl.getUniformLocation(program, 'u_modelMatrix');
    const viewProjMatrixLoc = gl.getUniformLocation(program, 'u_viewProjectionMatrix');
    const normalMatrixLoc = gl.getUniformLocation(program, 'u_normalMatrix');
    const textureLoc = gl.getUniformLocation(program, 'u_texture');
    const lightDirectionLoc = gl.getUniformLocation(program, 'u_lightDirection');
    const lightColorLoc = gl.getUniformLocation(program, 'u_lightColor');
    // Перевірка локацій... (пропущено для стислості)

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);

    // Налаштування атрибутів
    const posOffset = 0;
    gl.enableVertexAttribArray(positionAttribLoc);
    gl.vertexAttribPointer(positionAttribLoc, POSITION_COMPONENTS, gl.FLOAT, false, VERTEX_STRIDE_BYTES, posOffset);

    const uvOffset = POSITION_COMPONENTS * BYTES_PER_FLOAT;
    gl.enableVertexAttribArray(texcoordAttribLoc);
    gl.vertexAttribPointer(texcoordAttribLoc, TEXCOORD_COMPONENTS, gl.FLOAT, false, VERTEX_STRIDE_BYTES, uvOffset);

    const normalOffset = (POSITION_COMPONENTS + TEXCOORD_COMPONENTS) * BYTES_PER_FLOAT;
    gl.enableVertexAttribArray(normalAttribLoc);
    gl.vertexAttribPointer(normalAttribLoc, NORMAL_COMPONENTS, gl.FLOAT, false, VERTEX_STRIDE_BYTES, normalOffset); // Normalized=false, т.я. нормалізуємо в шейдері

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    console.log("VAO налаштовано для Pos, UV, Normal.");

    // 6. Налаштування Текстури WebGL (без змін)
    updateInfo('Налаштування текстури...');
    const texture = gl.createTexture();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, textureImage);
    gl.bindTexture(gl.TEXTURE_2D, null);
    console.log("Текстуру налаштовано.");

    // 7. Налаштування Сцени, Камери та Світла
    // --- Камера ---
    const viewProjectionMatrix = mat4.create();
    const eye = [0, 1, 4]; // Позиція камери
    const center = [0, 0, 0]; // Точка, куди дивимось
    const up = [0, 1, 0];    // Вектор "вгору"
    const fov = 45 * Math.PI / 180;
    const aspect = gl.canvas.clientWidth / gl.canvas.clientHeight;
    const near = 0.1;
    const far = 100.0;
    mat4.perspective(viewProjectionMatrix, fov, aspect, near, far);
    const viewMatrix = mat4.lookAt(mat4.create(), eye, center, up);
    mat4.multiply(viewProjectionMatrix, viewProjectionMatrix, viewMatrix); // Combine projection and view

    // --- Світло ---
    const lightDirection = vec3.normalize(vec3.create(), [-0.3, -0.5, -1.0]); // Напрямок ДО світла
    const lightColor = [1.0, 0.98, 0.9]; // Трохи теплий білий

    // --- Матриці Моделі та Нормалей ---
    const modelMatrix = mat4.create(); // Буде анімуватись
    const normalMatrix = mat3.create();

    // 8. Цикл Анімації та Рендерингу
    updateInfo('Запуск циклу рендерингу...');
    gl.enable(gl.DEPTH_TEST); // <-- Вмикаємо тест глибини!
    gl.enable(gl.CULL_FACE);  // <-- Вмикаємо відсікання задніх граней

    function frame(time) {
        // --- Анімація Моделі ---
        const now = time * 0.0005;
        mat4.identity(modelMatrix);
        mat4.rotateY(modelMatrix, modelMatrix, now);
        mat4.rotateX(modelMatrix, modelMatrix, Math.sin(now * 1.5) * 0.4);
        // Розрахунок нормальної матриці (інверсна транспонована 3x3 від modelMatrix)
        // Це важливо для коректної трансформації нормалей, особливо при нерівномірному масштабуванні
        mat3.normalFromMat4(normalMatrix, modelMatrix);

        // --- Рендеринг ---
        gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
        gl.clearColor(0.05, 0.05, 0.1, 1.0); // Темно-синій фон
        // Очищаємо буфер кольору ТА ГЛИБИНИ
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        gl.useProgram(program);
        gl.bindVertexArray(vao);

        // --- Встановлення Uniforms ---
        gl.uniformMatrix4fv(modelMatrixLoc, false, modelMatrix);
        gl.uniformMatrix4fv(viewProjMatrixLoc, false, viewProjectionMatrix);
        gl.uniformMatrix3fv(normalMatrixLoc, false, normalMatrix); // Передаємо нормальну матрицю
        gl.uniform3fv(lightDirectionLoc, lightDirection);
        gl.uniform3fv(lightColorLoc, lightColor);
        gl.uniform1i(textureLoc, 0); // Текстурний юніт 0

        // --- Прив'язка Текстури ---
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);

        // --- Малювання ---
        gl.drawArrays(gl.TRIANGLES, 0, 6); // 6 вершин квадрата

        updateInfo(`Кадр. Час: ${time.toFixed(0)}ms`);
        requestAnimationFrame(frame); // Наступний кадр
    }

    // Запуск циклу анімації
    requestAnimationFrame(frame);
}

// Запускаємо основну асинхронну функцію
main().catch(error => {
    displayError("Виникла критична помилка JavaScript", error);
});
