package com.shivnoveltynx.business.printing

import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.content.Context
import android.graphics.*
import android.graphics.pdf.PdfDocument
import com.google.zxing.BarcodeFormat
import com.google.zxing.MultiFormatWriter
import com.google.zxing.qrcode.QRCodeWriter
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import kotlin.math.roundToInt

enum class LabelMode { COMBINED, BARCODE_ONLY, QR_ONLY }

/**
 * Generates exact physical 50 mm × 25 mm thermal labels (NO A4 scaling).
 * - Thermal raster (203 dpi): 400 × 200 px
 * - PDF exact physical size: 142 × 71 PostScript points (50 mm × 25 mm at 72 dpi)
 */
object LabelGenerator50x25 {
    const val LABEL_WIDTH_MM = 50f
    const val LABEL_HEIGHT_MM = 25f
    private const val PDF_WIDTH_PT = 142   // 50mm * 72 / 25.4 = 141.73pt
    private const val PDF_HEIGHT_PT = 71   // 25mm * 72 / 25.4 = 70.87pt
    private const val BITMAP_W = 400       // 50mm @ 203 dpi
    private const val BITMAP_H = 200       // 25mm @ 203 dpi

    fun renderLabelBitmap(
        brand: String = "SHIV NOVELTY NX",
        productName: String,
        priceText: String,
        sku: String,
        barcodeValue: String,
        qrValue: String,
        mode: LabelMode = LabelMode.COMBINED,
    ): Bitmap {
        val bmp = Bitmap.createBitmap(BITMAP_W, BITMAP_H, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        canvas.drawColor(Color.WHITE)

        val blackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.BLACK }
        val borderPaint = Paint().apply {
            color = Color.BLACK
            style = Paint.Style.STROKE
            strokeWidth = 2f
        }
        canvas.drawRect(1f, 1f, (BITMAP_W - 1).toFloat(), (BITMAP_H - 1).toFloat(), borderPaint)

        // Header line: Brand + Price
        val brandPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = 15f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        canvas.drawText(brand, 10f, 22f, brandPaint)

        val pricePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = 19f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.RIGHT
        }
        canvas.drawText(priceText, (BITMAP_W - 10).toFloat(), 24f, pricePaint)

        canvas.drawLine(8f, 30f, (BITMAP_W - 8).toFloat(), 30f, blackPaint)

        // Product name (single trimmed line)
        val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = 14f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.NORMAL)
        }
        val safeTitle = if (productName.length > 34) productName.take(33) + "…" else productName
        canvas.drawText(safeTitle, 10f, 48f, titlePaint)

        val skuPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.DKGRAY
            textSize = 12f
            typeface = Typeface.MONOSPACE
        }

        when (mode) {
            LabelMode.COMBINED -> {
                val bc = encodeCode128(barcodeValue.ifBlank { sku }, 258, 92)
                bc?.let { canvas.drawBitmap(it, 10f, 58f, null) }
                val qr = encodeQr(qrValue.ifBlank { barcodeValue.ifBlank { sku } }, 112)
                qr?.let { canvas.drawBitmap(it, 278f, 54f, null) }
                canvas.drawText(barcodeValue.ifBlank { sku }, 10f, 170f, skuPaint)
                canvas.drawText("SKU: $sku", 10f, 188f, skuPaint)
            }
            LabelMode.BARCODE_ONLY -> {
                val bc = encodeCode128(barcodeValue.ifBlank { sku }, 372, 104)
                bc?.let { canvas.drawBitmap(it, 14f, 58f, null) }
                skuPaint.textAlign = Paint.Align.CENTER
                canvas.drawText("${barcodeValue.ifBlank { sku }}  |  SKU: $sku", BITMAP_W / 2f, 182f, skuPaint)
            }
            LabelMode.QR_ONLY -> {
                val qr = encodeQr(qrValue.ifBlank { barcodeValue.ifBlank { sku } }, 128)
                qr?.let { canvas.drawBitmap(it, 16f, 56f, null) }
                val metaPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    color = Color.BLACK
                    textSize = 14f
                    typeface = Typeface.MONOSPACE
                }
                canvas.drawText("SKU: $sku", 160f, 96f, metaPaint)
                canvas.drawText("ID: ${barcodeValue.ifBlank { sku }}", 160f, 122f, metaPaint)
                canvas.drawText("50×25 mm LABEL", 160f, 152f, skuPaint)
            }
        }
        return bmp
    }

    fun exportExactPdf(
        context: Context,
        labels: List<Bitmap>,
        copiesEach: Int = 1,
    ): File {
        val pdf = PdfDocument()
        var pageNum = 1
        val copies = copiesEach.coerceIn(1, 50)
        for (bmp in labels) {
            repeat(copies) {
                val info = PdfDocument.PageInfo.Builder(PDF_WIDTH_PT, PDF_HEIGHT_PT, pageNum++).create()
                val page = pdf.startPage(info)
                val dest = Rect(0, 0, PDF_WIDTH_PT, PDF_HEIGHT_PT)
                page.canvas.drawBitmap(bmp, null, dest, Paint(Paint.FILTER_BITMAP_FLAG))
                pdf.finishPage(page)
            }
        }
        val dir = File(context.filesDir, "labels").apply { mkdirs() }
        val out = File(dir, "snnx_labels_50x25mm_${System.currentTimeMillis()}.pdf")
        FileOutputStream(out).use { pdf.writeTo(it) }
        pdf.close()
        return out
    }

    /**
     * Builds TSPL2 commands for 50mm x 25mm thermal barcode printers (TSC, Xprinter, GoDEX, etc.).
     */
    fun buildTspl50x25(
        productName: String,
        priceText: String,
        sku: String,
        barcodeValue: String,
        qrValue: String,
        copies: Int = 1,
        density: Int = 10,
    ): ByteArray {
        val safeName = productName.replace("\"", "'").take(26)
        val bc = barcodeValue.ifBlank { sku }.replace("\"", "")
        val qr = qrValue.ifBlank { bc }.replace("\"", "")
        val tspl = buildString {
            appendLine("SIZE 50 mm, 25 mm")
            appendLine("GAP 2 mm, 0 mm")
            appendLine("DENSITY ${density.coerceIn(1, 15)}")
            appendLine("DIRECTION 1")
            appendLine("CLS")
            appendLine("TEXT 12,10,\"2\",0,1,1,\"SHIV NOVELTY NX\"")
            appendLine("TEXT 290,10,\"2\",0,1,1,\"$priceText\"")
            appendLine("TEXT 12,38,\"1\",0,1,1,\"$safeName\"")
            appendLine("BARCODE 12,62,\"128\",74,1,0,2,2,\"$bc\"")
            appendLine("QRCODE 286,58,L,3,A,0,\"$qr\"")
            appendLine("TEXT 12,164,\"1\",0,1,1,\"SKU: $sku\"")
            appendLine("PRINT ${copies.coerceIn(1, 50)},1")
        }
        return tspl.toByteArray(Charsets.US_ASCII)
    }

    @SuppressLint("MissingPermission")
    fun sendRawToBluetoothPrinter(context: Context, macAddress: String, payload: ByteArray): Result<Unit> {
        return runCatching {
            val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
            val adapter = manager.adapter ?: error("Bluetooth not available on this device")
            val device = adapter.getRemoteDevice(macAddress)
            val sppUuid = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
            val socket = device.createRfcommSocketToServiceRecord(sppUuid)
            socket.use {
                it.connect()
                it.outputStream.write(payload)
                it.outputStream.flush()
            }
        }
    }

    private fun encodeCode128(text: String, width: Int, height: Int): Bitmap? = runCatching {
        val matrix = MultiFormatWriter().encode(text.ifBlank { "SNX000000" }, BarcodeFormat.CODE_128, width, height)
        val pixels = IntArray(width * height)
        for (y in 0 until height) {
            val offset = y * width
            for (x in 0 until width) {
                pixels[offset + x] = if (matrix.get(x, y)) Color.BLACK else Color.WHITE
            }
        }
        Bitmap.createBitmap(pixels, width, height, Bitmap.Config.ARGB_8888)
    }.getOrNull()

    private fun encodeQr(text: String, size: Int): Bitmap? = runCatching {
        val matrix = QRCodeWriter().encode(text.ifBlank { "SNXQ-EMPTY" }, BarcodeFormat.QR_CODE, size, size)
        val pixels = IntArray(size * size)
        for (y in 0 until size) {
            val offset = y * size
            for (x in 0 until size) {
                pixels[offset + x] = if (matrix.get(x, y)) Color.BLACK else Color.WHITE
            }
        }
        Bitmap.createBitmap(pixels, size, size, Bitmap.Config.ARGB_8888)
    }.getOrNull()
}
