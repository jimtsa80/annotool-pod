// Minimal uncompressed RGB PNG writer (no deps) for test fixtures.
import zlib from "node:zlib";

function crcTable() {
	const table = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
		table[n] = c >>> 0;
	}
	return table;
}
const CRC = crcTable();

function crc32(buf) {
	let c = 0xffffffff;
	for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

function u32(n) {
	const b = Buffer.alloc(4);
	b.writeUInt32BE(n >>> 0, 0);
	return b;
}

function chunk(type, data) {
	const typeBuf = Buffer.from(type, "ascii");
	const len = u32(data.length);
	const crc = u32(crc32(Buffer.concat([typeBuf, data])));
	return Buffer.concat([len, typeBuf, data, crc]);
}

export class PNG {
	constructor(width, height) {
		this.width = width;
		this.height = height;
		this.data = Buffer.alloc(width * height * 4);
	}
	encode() {
		const { width, height, data } = this;
		const raw = Buffer.alloc((width * 3 + 1) * height);
		for (let y = 0; y < height; y++) {
			const row = y * (width * 3 + 1);
			raw[row] = 0;
			for (let x = 0; x < width; x++) {
				const s = (y * width + x) * 4;
				const d = row + 1 + x * 3;
				raw[d] = data[s];
				raw[d + 1] = data[s + 1];
				raw[d + 2] = data[s + 2];
			}
		}
		const ihdr = Buffer.alloc(13);
		ihdr.writeUInt32BE(width, 0);
		ihdr.writeUInt32BE(height, 4);
		ihdr[8] = 8; // bit depth
		ihdr[9] = 2; // RGB
		ihdr[10] = 0;
		ihdr[11] = 0;
		ihdr[12] = 0;
		const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
		return Buffer.concat([
			sig,
			chunk("IHDR", ihdr),
			chunk("IDAT", zlib.deflateSync(raw)),
			chunk("IEND", Buffer.alloc(0))
		]);
	}
}
