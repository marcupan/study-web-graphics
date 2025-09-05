// Припускаємо, що gl-matrix вже підключено через HTML
const {mat4, mat3, vec3} = glMatrix;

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

async function loadImage(url) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = (err) => reject(new Error(`Не вдалося завантажити зображення: ${url}. Помилка: ${err}`));
        img.src = url;
    });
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

// ВИПРАВЛЕНО: Обробка null для fragmentShader
function createProgram(gl, vertexShader, fragmentShader) {
    const program = gl.createProgram();
    gl.attachShader(program, vertexShader);
    // Приєднуємо фрагментний шейдер, тільки якщо він існує
    if (fragmentShader) {
        gl.attachShader(program, fragmentShader);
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
    const gl = canvas.getContext('webgl2', {depth: true, antialias: true});
    if (!gl) {
        displayError("WebGL 2 не підтримується.");
        return;
    }
    console.log("WebGL 2 контекст отримано.");

    // 2. Завантаження Ресурсів
    updateInfo('Завантаження ресурсів...');
    let depthVertexSource, mainVertexSource, mainFragmentSource, textureImage;
    try { // ... (як раніше) ...
        [depthVertexSource, mainVertexSource, mainFragmentSource, textureImage] = await Promise.all([
            loadFile('depth_vertex.glsl'),
            loadFile('main_vertex.glsl'),
            loadFile('main_fragment.glsl'),
            loadImage('texture.png') // !!! Переконайтесь, що файл існує !!!
        ]);
        console.log("Шейдери та зображення завантажено.");
    } catch (error) {
        displayError("Не вдалося завантажити ресурси", error);
        return;
    }

    // 3. Компіляція та Лінкування Програм
    updateInfo('Створення програм...');
    let depthProgram, renderProgram;
    try {
        // --- Завантаження ВСІХ необхідних шейдерів ---
        // Додаємо завантаження мінімального фрагментного шейдера для глибини
        const [depthVertexSource, mainVertexSource, mainFragmentSource, depthFragmentSource, textureImage] = await Promise.all([
            loadFile('depth_vertex.glsl'),
            loadFile('main_vertex.glsl'),
            loadFile('main_fragment.glsl'),
            loadFile('depth_fragment.glsl'), // <-- Завантажуємо новий шейдер
            loadImage('texture.png')
        ]);
        console.log("Шейдери та зображення завантажено.");

        // --- Компіляція шейдерів ---
        const depthVS = createShader(gl, gl.VERTEX_SHADER, depthVertexSource);
        const depthFS = createShader(gl, gl.FRAGMENT_SHADER, depthFragmentSource); // <-- Компілюємо мінімальний FS
        const mainVS = createShader(gl, gl.VERTEX_SHADER, mainVertexSource);
        const mainFS = createShader(gl, gl.FRAGMENT_SHADER, mainFragmentSource);

        // --- Створення програм ---
        // Тепер передаємо depthFS в createProgram для depthProgram
        depthProgram = createProgram(gl, depthVS, depthFS); // <-- Передаємо depthFS
        renderProgram = createProgram(gl, mainVS, mainFS);

        // --- Очистка шейдерів ---
        gl.deleteShader(depthVS);
        gl.deleteShader(depthFS); // <-- Видаляємо depthFS
        gl.deleteShader(mainVS);
        gl.deleteShader(mainFS);
        console.log("Програми створено.");

    } catch (error) {
        displayError("Помилка створення програм", error);
        // Важливо очистити потенційно створені програми, якщо помилка сталася пізніше
        if (depthProgram) gl.deleteProgram(depthProgram);
        if (renderProgram) gl.deleteProgram(renderProgram);
        return;
    }


    // 4. Налаштування Сцени (Геометрія, Матриці, Світло)
    updateInfo('Налаштування сцени...');
    // --- Геометрія (як раніше) ---
    const planeSize = 5.0;
    const planeY = -0.5;
    const planeVertices = new Float32Array([-planeSize, planeY, -planeSize, 0, 0, 0, 1, 0, planeSize, planeY, -planeSize, 1, 0, 0, 1, 0, -planeSize, planeY, planeSize, 0, 1, 0, 1, 0, planeSize, planeY, planeSize, 1, 1, 0, 1, 0]);
    const planeIndices = new Uint32Array([0, 1, 2, 2, 1, 3]);
    const planeVertexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, planeVertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, planeVertices, gl.STATIC_DRAW);
    const planeIndexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, planeIndexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, planeIndices, gl.STATIC_DRAW);
    const squareSize = 0.5;
    const squareVertices = new Float32Array([-squareSize, -squareSize, 0, 0, 1, 0, 0, 1, squareSize, -squareSize, 0, 1, 1, 0, 0, 1, squareSize, squareSize, 0, 1, 0, 0, 0, 1, -squareSize, squareSize, 0, 0, 0, 0, 0, 1]);
    const squareIndices = new Uint32Array([0, 1, 2, 0, 2, 3]);
    const squareVertexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, squareVertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, squareVertices, gl.STATIC_DRAW);
    const squareIndexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, squareIndexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, squareIndices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    const vertexStrideBytes = (3 + 2 + 3) * 4; // 32 байти

    // --- Матриці та Світло (як раніше) ---
    const cameraMatrix = mat4.create();
    const lightMatrix = mat4.create();
    const modelMatrixPlane = mat4.create();
    const modelMatrixSquare = mat4.create();
    const normalMatrixSquare = mat3.create();
    const cameraPos = [0, 1.5, 5];
    mat4.perspective(cameraMatrix, 50 * Math.PI / 180, canvas.width / canvas.height, 0.1, 100.0);
    const viewMatrix = mat4.lookAt(mat4.create(), cameraPos, [0, 0, 0], [0, 1, 0]);
    mat4.multiply(cameraMatrix, cameraMatrix, viewMatrix);
    const lightPos = [5, 4, 4];
    const lightTarget = [0, 0, 0];
    const lightDirection = vec3.normalize(vec3.create(), vec3.subtract(vec3.create(), lightTarget, lightPos));
    const lightDirectionToLight = vec3.negate(vec3.create(), lightDirection);
    const lightColor = [1.0, 1.0, 0.95];
    const lightProjection = mat4.ortho(mat4.create(), -6, 6, -6, 6, 0.1, 20);
    const lightView = mat4.lookAt(mat4.create(), lightPos, lightTarget, [0, 1, 0]);
    mat4.multiply(lightMatrix, lightProjection, lightView);


    // 5. Налаштування Карти Тіней (FBO + Текстура Глибини)
    updateInfo('Налаштування карти тіней...');
    const SHADOW_MAP_SIZE = 1024;
    const shadowDepthTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, shadowDepthTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_MAP_SIZE, SHADOW_MAP_SIZE, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);

    const shadowFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowDepthTexture, 0);
    // ---> ВАЖЛИВО для FBO тільки з глибиною <---
    // Вказуємо, що ми не будемо малювати в буфер кольору
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    // ---> Кінець важливого блоку <---
    const fboStatus = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (fboStatus !== gl.FRAMEBUFFER_COMPLETE) {
        displayError(`Framebuffer не повний: статус 0x${fboStatus.toString(16)}`);
        return;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    console.log("Карту тіней (FBO + Текстура) налаштовано.");


    // 6. Створення VAO та Налаштування Атрибутів
    updateInfo('Налаштування VAO...');

    // ===> ДОДАНО ВИЗНАЧЕННЯ setupVao <===
    function setupVao(buffer) {
        const vao = gl.createVertexArray();
        if (!vao) {
            throw new Error("Не вдалося створити VAO");
        }
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer); // Використовуємо переданий буфер

        const positionAttribLoc = 0; // layout(location = 0)
        const texcoordAttribLoc = 1; // layout(location = 1)
        const normalAttribLoc = 2;   // layout(location = 2)

        // Налаштування атрибутів
        // Position (vec3)
        gl.enableVertexAttribArray(positionAttribLoc);
        gl.vertexAttribPointer(positionAttribLoc, 3, gl.FLOAT, false, vertexStrideBytes, 0);
        // TexCoord (vec2)
        gl.enableVertexAttribArray(texcoordAttribLoc);
        gl.vertexAttribPointer(texcoordAttribLoc, 2, gl.FLOAT, false, vertexStrideBytes, 3 * 4); // Offset 12
        // Normal (vec3)
        gl.enableVertexAttribArray(normalAttribLoc);
        gl.vertexAttribPointer(normalAttribLoc, 3, gl.FLOAT, false, vertexStrideBytes, (3 + 2) * 4); // Offset 20

        gl.bindVertexArray(null); // Відв'язуємо VAO
        gl.bindBuffer(gl.ARRAY_BUFFER, null); // Відв'язуємо буфер
        return vao;
    }

    // ===> КІНЕЦЬ ВИЗНАЧЕННЯ setupVao <===

    const vaoPlane = setupVao(planeVertexBuffer);
    const vaoSquare = setupVao(squareVertexBuffer);
    console.log("VAO створено.");

    // 6.5 Налаштування Дифузної Текстури WebGL (Цей блок, ймовірно, відсутній)
    // =============================================================
    updateInfo('Налаштування дифузної текстури...');
    const texture = gl.createTexture(); // <--- Оголошення змінної 'texture'
    if (!texture) {
        displayError("Не вдалося створити текстуру WebGL.");
        return; // Зупиняємо, якщо текстуру не створено
    }

    // Налаштування завантаження: перевертаємо зображення по Y
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

    // Прив'язка та налаштування параметрів текстури
    // (Можна прив'язати до юніта 0 пізніше, перед рендерингом)
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); // Повторення текстури
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); // Лінійна фільтрація
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    // Завантажуємо дані зображення в текстуру
    gl.texImage2D(
        gl.TEXTURE_2D,       // Ціль
        0,                   // Рівень міпмапи
        gl.RGBA,             // Внутрішній формат GPU
        gl.RGBA,             // Формат даних джерела
        gl.UNSIGNED_BYTE,    // Тип даних джерела
        textureImage         // Зображення (Image об'єкт)
    );

    // Опціонально: Генерація міпмап (якщо MIN_FILTER це вимагає)
    // gl.generateMipmap(gl.TEXTURE_2D);

    gl.bindTexture(gl.TEXTURE_2D, null); // Відв'язуємо текстуру після налаштування
    console.log("Дифузну текстуру WebGL налаштовано.");
    // =============================================================


    // 7. Отримання Локацій Uniforms
    updateInfo('Отримання локацій uniforms...');

    // Функція для перевірки локації
    function getSafeUniformLocation(program, name) {
        const location = gl.getUniformLocation(program, name);
        // Повертаємо null або location, щоб потім зручніше перевіряти
        // Хоча для надійності краще кидати помилку тут
        // if (location === null) console.warn(`Uniform "${name}" не знайдено або неактивно.`);
        return location;
    }

    const depthLocs = {
        modelMatrix: getSafeUniformLocation(depthProgram, 'u_modelMatrix'),
        lightMatrix: getSafeUniformLocation(depthProgram, 'u_lightMatrix'),
    };
    const renderLocs = {
        modelMatrix: getSafeUniformLocation(renderProgram, 'u_modelMatrix'),
        cameraMatrix: getSafeUniformLocation(renderProgram, 'u_cameraMatrix'),
        lightMatrix: getSafeUniformLocation(renderProgram, 'u_lightMatrix'),
        normalMatrix: getSafeUniformLocation(renderProgram, 'u_normalMatrix'),
        texture: getSafeUniformLocation(renderProgram, 'u_texture'),
        shadowMap: getSafeUniformLocation(renderProgram, 'u_shadowMap'),
        lightDirection: getSafeUniformLocation(renderProgram, 'u_lightDirection'),
        lightColor: getSafeUniformLocation(renderProgram, 'u_lightColor'),
    };
    // Додаємо перевірку, чи всі локації знайдено (приклад)
    if (Object.values(depthLocs).some(loc => loc === null) || Object.values(renderLocs).some(loc => loc === null)) {
        displayError("Не вдалося отримати одну або більше локацій uniform.");
        return; // Зупиняємо, якщо щось не знайдено
    }


    // 8. Цикл Рендерингу (Два Проходи)
    updateInfo('Запуск циклу рендерингу...');
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL); // Важливо для тіней з порівнянням LEQUAL
    gl.enable(gl.CULL_FACE);

    // Налаштування дифузної текстури (один раз)
    const diffuseTextureUnit = 0; // Юніт для дифузної текстури
    gl.activeTexture(gl.TEXTURE0 + diffuseTextureUnit);
    gl.bindTexture(gl.TEXTURE_2D, texture);

    // Налаштування текстури тіней (один раз)
    const shadowTextureUnit = 1; // Юніт для карти тіней
    gl.activeTexture(gl.TEXTURE0 + shadowTextureUnit);
    gl.bindTexture(gl.TEXTURE_2D, shadowDepthTexture);

    function frame(time) {
        // --- Анімація Квадрата ---
        const now = time * 0.0004;
        mat4.identity(modelMatrixSquare);
        mat4.translate(modelMatrixSquare, modelMatrixSquare, [0, 0.3, 0]);
        mat4.rotateY(modelMatrixSquare, modelMatrixSquare, now * 1.2);
        mat4.rotateX(modelMatrixSquare, modelMatrixSquare, Math.sin(now * 1.5) * 0.6);
        mat3.normalFromMat4(normalMatrixSquare, modelMatrixSquare);

        // === Прохід 1: Рендеринг Карти Тіней ===
        gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
        gl.viewport(0, 0, SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
        gl.clear(gl.DEPTH_BUFFER_BIT);

        gl.useProgram(depthProgram);
        gl.uniformMatrix4fv(depthLocs.lightMatrix, false, lightMatrix);

        gl.cullFace(gl.FRONT); // Відсікання передніх граней

        // Площина
        gl.bindVertexArray(vaoPlane);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, planeIndexBuffer);
        gl.uniformMatrix4fv(depthLocs.modelMatrix, false, modelMatrixPlane);
        gl.drawElements(gl.TRIANGLES, planeIndices.length, gl.UNSIGNED_INT, 0);
        // Квадрат
        gl.bindVertexArray(vaoSquare);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, squareIndexBuffer);
        gl.uniformMatrix4fv(depthLocs.modelMatrix, false, modelMatrixSquare);
        gl.drawElements(gl.TRIANGLES, squareIndices.length, gl.UNSIGNED_INT, 0);

        gl.cullFace(gl.BACK); // Стандартне відсікання
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); // Повертаємось до canvas

        // === Прохід 2: Основний Рендеринг Сцени ===
        gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
        gl.clearColor(0.1, 0.1, 0.15, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        gl.useProgram(renderProgram);

        // Встановлюємо спільні uniforms
        gl.uniformMatrix4fv(renderLocs.cameraMatrix, false, cameraMatrix);
        gl.uniformMatrix4fv(renderLocs.lightMatrix, false, lightMatrix);
        gl.uniform3fv(renderLocs.lightDirection, lightDirectionToLight);
        gl.uniform3fv(renderLocs.lightColor, lightColor);
        // Встановлюємо текстурні юніти
        gl.uniform1i(renderLocs.texture, diffuseTextureUnit); // Юніт 0
        gl.uniform1i(renderLocs.shadowMap, shadowTextureUnit); // Юніт 1
        // Текстури вже прив'язані до юнітів вище

        // Малюємо Площину
        gl.bindVertexArray(vaoPlane);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, planeIndexBuffer);
        gl.uniformMatrix4fv(renderLocs.modelMatrix, false, modelMatrixPlane);
        mat3.identity(normalMatrixSquare); // Використаємо ту саму змінну, але з одиничною матрицею
        gl.uniformMatrix3fv(renderLocs.normalMatrix, false, normalMatrixSquare);
        gl.drawElements(gl.TRIANGLES, planeIndices.length, gl.UNSIGNED_INT, 0);

        // Малюємо Квадрат
        gl.bindVertexArray(vaoSquare);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, squareIndexBuffer);
        gl.uniformMatrix4fv(renderLocs.modelMatrix, false, modelMatrixSquare);
        mat3.normalFromMat4(normalMatrixSquare, modelMatrixSquare); // Розраховуємо
        gl.uniformMatrix3fv(renderLocs.normalMatrix, false, normalMatrixSquare);
        gl.drawElements(gl.TRIANGLES, squareIndices.length, gl.UNSIGNED_INT, 0);

        gl.bindVertexArray(null);

        updateInfo(`Кадр. Час: ${time.toFixed(0)}ms`);
        requestAnimationFrame(frame);
    }

    // Запуск
    requestAnimationFrame(frame);
}

// Запуск основної функції
main().catch(err => {
    console.error(err);
    displayError("Виникла критична помилка JavaScript", err);
});
