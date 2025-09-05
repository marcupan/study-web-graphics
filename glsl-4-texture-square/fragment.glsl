#version 300 es
precision mediump float;

// Вхідні інтерпольовані текстурні координати
in vec2 v_texcoord;

// Uniform для текстури
uniform sampler2D u_texture;

// Вихідний колір фрагмента
out vec4 fragColor;

void main() {
    // Читаємо колір з текстури u_texture за координатами v_texcoord
    fragColor = texture(u_texture, v_texcoord);
}
