package com.shivnoveltynx.business.ui.screens

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.shivnoveltynx.business.SnnxApp
import com.shivnoveltynx.business.data.model.*
import com.shivnoveltynx.business.ui.components.MonoCard
import com.shivnoveltynx.business.ui.components.MonoTopBar
import com.shivnoveltynx.business.ui.theme.MonoColors
import com.shivnoveltynx.business.ui.theme.monoInputColors
import com.shivnoveltynx.business.ui.theme.monoOutlinedBorder
import com.shivnoveltynx.business.ui.theme.monoOutlinedButtonColors
import com.shivnoveltynx.business.ui.theme.monoPrimaryButtonColors
import com.shivnoveltynx.business.ui.theme.monoSwitchColors
import kotlinx.coroutines.launch
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.toRequestBody

private val SIZE_PRESETS = mapOf(
    "Bangles" to listOf("2.2", "2.4", "2.6", "2.8", "2.10"),
    "Rings" to listOf("6", "7", "8", "9", "10", "11", "12"),
    "Belts" to listOf("28", "30", "32", "34", "36", "38", "40"),
    "Watches" to listOf("36mm", "38mm", "40mm", "42mm", "44mm"),
)

@Composable
fun ProductEditorScreen(
    existing: VerifiedProduct? = null,
    onBack: () -> Unit,
    onSaved: (VerifiedProduct) -> Unit,
) {
    val ctx = LocalContext.current
    val app = ctx.applicationContext as SnnxApp
    val scope = rememberCoroutineScope()

    var categories by remember { mutableStateOf<List<CategoryDto>>(emptyList()) }
    var catMenuExpanded by remember { mutableStateOf(false) }

    var name by remember { mutableStateOf(existing?.name ?: "") }
    var description by remember { mutableStateOf(existing?.description ?: "") }
    var selectedCatId by remember { mutableStateOf(existing?.categoryId) }
    var selectedCatName by remember { mutableStateOf(existing?.category?.ifBlank { "Select Category" } ?: "Select Category") }

    var mrp by remember { mutableStateOf(existing?.mrp?.takeIf { it > 0 }?.toInt()?.toString() ?: "") }
    var sellingPrice by remember { mutableStateOf(existing?.sellingPrice?.takeIf { it > 0 }?.toInt()?.toString() ?: "") }
    var purchasePrice by remember { mutableStateOf(existing?.purchasePrice?.takeIf { it > 0 }?.toInt()?.toString() ?: "") }
    var hsnCode by remember { mutableStateOf(existing?.hsnCode ?: "") }
    var gstRate by remember { mutableStateOf(existing?.gstRate?.takeIf { it > 0 }?.toString() ?: "0") }

    var sku by remember { mutableStateOf(existing?.sku ?: "") }
    var barcode by remember { mutableStateOf(existing?.barcode ?: "") }
    var qrId by remember { mutableStateOf(existing?.qrIdentifier ?: "") }

    var sizeMode by remember { mutableStateOf(existing?.sizeMode ?: "no_size") }
    var customSizesText by remember { mutableStateOf(existing?.variants?.mapNotNull { it.size }?.filter { it !in listOf("NO SIZE", "FREE SIZE", "STANDARD SIZE") }?.joinToString(", ") ?: "") }
    var initialStock by remember { mutableStateOf(existing?.availableStock?.toString() ?: "0") }
    var whStock by remember { mutableStateOf(existing?.warehouseStock?.toString() ?: "0") }
    var storeStock by remember { mutableStateOf(existing?.storeStock?.toString() ?: "0") }
    var storageLocation by remember { mutableStateOf(existing?.location?.storageLocation ?: "Main Store") }
    var shelfCode by remember { mutableStateOf(existing?.location?.shelfCode ?: "") }
    var rackCode by remember { mutableStateOf(existing?.location?.rackCode ?: "") }
    var minThreshold by remember { mutableStateOf(existing?.minStockThreshold?.toString() ?: "5") }

    var onlineVisible by remember { mutableStateOf(existing?.onlineVisible ?: true) }
    var pickedImageUri by remember { mutableStateOf<Uri?>(null) }
    var saving by remember { mutableStateOf(false) }
    var msg by remember { mutableStateOf<String?>(null) }

    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) pickedImageUri = uri
    }

    LaunchedEffect(Unit) {
        runCatching { app.api.getCategories().body()?.categories }.getOrNull()?.let { categories = it }
    }

    Column(Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar(
            title = if (existing == null) "Add New Product" else "Edit Product",
            subtitle = "Shiv Novelty NX Retail Catalog",
            leading = { IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, null, tint = Color.White) } },
        )

        LazyColumn(contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            // 1. Photo Upload
            item {
                MonoCard(Modifier.fillMaxWidth()) {
                    Text("Product Photo", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Spacer(Modifier.height(8.dp))
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        AsyncImage(
                            model = pickedImageUri ?: existing?.image,
                            contentDescription = "Product Photo",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.size(84.dp).background(MonoColors.SoftGrey, RoundedCornerShape(10.dp)),
                        )
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Button(
                                onClick = { imagePicker.launch("image/*") },
                                colors = monoPrimaryButtonColors(),
                                shape = RoundedCornerShape(8.dp),
                            ) {
                                Icon(Icons.Outlined.AddPhotoAlternate, null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(if (pickedImageUri != null) "Change Photo" else "Select Photo", fontSize = 12.sp)
                            }
                            Text("Uploaded straight to Shiv Novelty NX Cloudinary storage.", fontSize = 11.sp, color = MonoColors.MutedText)
                        }
                    }
                }
            }

            // 2. Basic Info & Category
            item {
                MonoCard(Modifier.fillMaxWidth()) {
                    Text("Basic Information", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Product Name *") }, colors = monoInputColors(), singleLine = true, modifier = Modifier.fillMaxWidth())
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(value = description, onValueChange = { description = it }, label = { Text("Description") }, colors = monoInputColors(), maxLines = 3, modifier = Modifier.fillMaxWidth())
                    Spacer(Modifier.height(8.dp))
                    Box {
                        OutlinedButton(
                            onClick = { catMenuExpanded = true },
                            colors = monoOutlinedButtonColors(),
                            border = monoOutlinedBorder(),
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(8.dp),
                        ) {
                            Text("Category: $selectedCatName", color = MonoColors.InkBlack, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                            Icon(Icons.Outlined.ArrowDropDown, null, tint = MonoColors.InkBlack)
                        }
                        DropdownMenu(
                            expanded = catMenuExpanded,
                            onDismissRequest = { catMenuExpanded = false },
                            containerColor = Color.White,
                        ) {
                            categories.take(60).forEach { cat ->
                                DropdownMenuItem(
                                    text = { Text(cat.name, color = MonoColors.InkBlack, fontWeight = FontWeight.Medium) },
                                    onClick = {
                                        selectedCatId = cat.id
                                        selectedCatName = cat.name
                                        catMenuExpanded = false
                                    },
                                )
                            }
                        }
                    }
                }
            }

            // 3. Pricing & Tax
            item {
                MonoCard(Modifier.fillMaxWidth()) {
                    Text("Pricing & Tax", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(value = mrp, onValueChange = { mrp = it.filter { c -> c.isDigit() || c == '.' } }, label = { Text("MRP (₹) *") }, colors = monoInputColors(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, modifier = Modifier.weight(1f))
                        OutlinedTextField(value = sellingPrice, onValueChange = { sellingPrice = it.filter { c -> c.isDigit() || c == '.' } }, label = { Text("Selling (₹) *") }, colors = monoInputColors(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, modifier = Modifier.weight(1f))
                    }
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(value = purchasePrice, onValueChange = { purchasePrice = it.filter { c -> c.isDigit() || c == '.' } }, label = { Text("Cost (₹)") }, colors = monoInputColors(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, modifier = Modifier.weight(1f))
                        OutlinedTextField(value = hsnCode, onValueChange = { hsnCode = it }, label = { Text("HSN") }, colors = monoInputColors(), singleLine = true, modifier = Modifier.weight(1f))
                        OutlinedTextField(value = gstRate, onValueChange = { gstRate = it.filter { c -> c.isDigit() || c == '.' } }, label = { Text("GST %") }, colors = monoInputColors(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, modifier = Modifier.weight(1f))
                    }
                }
            }

            // 4. SKU, Barcode & QR
            item {
                MonoCard(Modifier.fillMaxWidth()) {
                    Text("SKU, Barcode & QR Code", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Text("Leave Barcode/QR blank to auto-generate unique codes.", fontSize = 11.sp, color = MonoColors.MutedText)
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(value = sku, onValueChange = { sku = it }, label = { Text("SKU") }, colors = monoInputColors(), singleLine = true, modifier = Modifier.fillMaxWidth())
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(value = barcode, onValueChange = { barcode = it }, label = { Text("Barcode (Code 128 / EAN)") }, colors = monoInputColors(), singleLine = true, modifier = Modifier.fillMaxWidth())
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(value = qrId, onValueChange = { qrId = it }, label = { Text("QR Identifier") }, colors = monoInputColors(), singleLine = true, modifier = Modifier.fillMaxWidth())
                }
            }

            // 5. Universal Retail Size Matrix (NO forced clothing sizes!)
            item {
                MonoCard(Modifier.fillMaxWidth()) {
                    Text("Universal Size Matrix", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Text("Category-aware sizing for Jewellery, Beauty, Watches, Belts & Daily Essentials.", fontSize = 11.sp, color = MonoColors.MutedText)
                    Spacer(Modifier.height(8.dp))
                    Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("no_size" to "No Size", "free_size" to "Free Size", "standard_size" to "Standard", "multiple_sizes" to "Multiple Sizes").forEach { (k, lbl) ->
                            val sel = sizeMode == k
                            Surface(
                                color = if (sel) MonoColors.InkBlack else MonoColors.SoftGrey,
                                shape = RoundedCornerShape(999.dp),
                                modifier = Modifier.clickable { sizeMode = k },
                            ) { Text(lbl, color = if (sel) Color.White else MonoColors.InkBlack, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp)) }
                        }
                    }
                    if (sizeMode == "multiple_sizes") {
                        Spacer(Modifier.height(8.dp))
                        Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            SIZE_PRESETS.forEach { (presetName, list) ->
                                OutlinedButton(
                                    onClick = { customSizesText = list.joinToString(", ") },
                                    colors = monoOutlinedButtonColors(),
                                    border = monoOutlinedBorder(),
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                    shape = RoundedCornerShape(8.dp),
                                ) { Text(presetName, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MonoColors.InkBlack) }
                            }
                        }
                        Spacer(Modifier.height(6.dp))
                        OutlinedTextField(
                            value = customSizesText,
                            onValueChange = { customSizesText = it },
                            label = { Text("Sizes (comma separated, e.g. 2.2, 2.4, 2.6)") },
                            colors = monoInputColors(),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }

            // 6. Stock & Location
            item {
                MonoCard(Modifier.fillMaxWidth()) {
                    Text("Stock & Location", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(value = initialStock, onValueChange = { initialStock = it.filter(Char::isDigit) }, label = { Text("Stock Qty") }, colors = monoInputColors(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, modifier = Modifier.weight(1f))
                        OutlinedTextField(value = minThreshold, onValueChange = { minThreshold = it.filter(Char::isDigit) }, label = { Text("Min Alert") }, colors = monoInputColors(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, modifier = Modifier.weight(1f))
                    }
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(value = whStock, onValueChange = { whStock = it.filter(Char::isDigit) }, label = { Text("Warehouse") }, colors = monoInputColors(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, modifier = Modifier.weight(1f))
                        OutlinedTextField(value = storeStock, onValueChange = { storeStock = it.filter(Char::isDigit) }, label = { Text("Store") }, colors = monoInputColors(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, modifier = Modifier.weight(1f))
                    }
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(value = storageLocation, onValueChange = { storageLocation = it }, label = { Text("Location") }, colors = monoInputColors(), singleLine = true, modifier = Modifier.weight(1f))
                        OutlinedTextField(value = shelfCode, onValueChange = { shelfCode = it }, label = { Text("Shelf") }, colors = monoInputColors(), singleLine = true, modifier = Modifier.weight(1f))
                        OutlinedTextField(value = rackCode, onValueChange = { rackCode = it }, label = { Text("Rack") }, colors = monoInputColors(), singleLine = true, modifier = Modifier.weight(1f))
                    }
                    Spacer(Modifier.height(8.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Visible on Website", color = MonoColors.InkBlack, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, modifier = Modifier.weight(1f))
                        Switch(checked = onlineVisible, onCheckedChange = { onlineVisible = it }, colors = monoSwitchColors())
                    }
                }
            }

            // 7. Save CTA
            item {
                if (msg != null) {
                    MonoCard(dark = true, modifier = Modifier.fillMaxWidth()) { Text(msg!!, color = Color.White, fontSize = 12.sp) }
                    Spacer(Modifier.height(8.dp))
                }
                Button(
                    enabled = !saving,
                    modifier = Modifier.fillMaxWidth().height(50.dp),
                    shape = RoundedCornerShape(10.dp),
                    colors = monoPrimaryButtonColors(),
                    onClick = {
                        if (name.isBlank()) { msg = "Product name is required."; return@Button }
                        val mrpD = mrp.toDoubleOrNull() ?: sellingPrice.toDoubleOrNull() ?: 0.0
                        val sellD = sellingPrice.toDoubleOrNull() ?: mrpD
                        if (sellD <= 0) { msg = "Enter a valid selling price."; return@Button }

                        saving = true
                        msg = "Saving product..."
                        scope.launch {
                            try {
                                val qty = initialStock.toIntOrNull() ?: 0
                                val variants = if (sizeMode == "multiple_sizes" && customSizesText.isNotBlank()) {
                                    customSizesText.split(",").map { it.trim() }.filter { it.isNotBlank() }.map { s ->
                                        VariantInput(size = s, stock = qty, sellingPrice = sellD, mrp = mrpD)
                                    }
                                } else null

                                val req = SaveProductRequest(
                                    name = name.trim(),
                                    description = description.trim(),
                                    categoryId = selectedCatId,
                                    mrp = mrpD,
                                    sellingPrice = sellD,
                                    purchasePrice = purchasePrice.toDoubleOrNull() ?: 0.0,
                                    gstRate = gstRate.toDoubleOrNull() ?: 0.0,
                                    hsnCode = hsnCode.trim().ifBlank { null },
                                    sku = sku.trim().ifBlank { null },
                                    barcode = barcode.trim().ifBlank { null },
                                    qrIdentifier = qrId.trim().ifBlank { null },
                                    sizeMode = sizeMode,
                                    initialStock = qty,
                                    warehouseStock = whStock.toIntOrNull() ?: 0,
                                    storeStock = storeStock.toIntOrNull() ?: 0,
                                    storageLocation = storageLocation.trim().ifBlank { "Main Store" },
                                    shelfCode = shelfCode.trim(),
                                    rackCode = rackCode.trim(),
                                    minStockThreshold = minThreshold.toIntOrNull() ?: 5,
                                    onlineVisible = onlineVisible,
                                    variants = variants,
                                )

                                val res = if (existing == null) app.api.createProduct(req) else app.api.updateProduct(existing.id, req)
                                val savedProd = res.body()?.product
                                if (res.isSuccessful && savedProd != null) {
                                    // Upload picked image via multipart to Cloudinary
                                    if (pickedImageUri != null) {
                                        msg = "Uploading photo..."
                                        val bytes = ctx.contentResolver.openInputStream(pickedImageUri!!)?.use { it.readBytes() }
                                        if (bytes != null) {
                                            val mime = ctx.contentResolver.getType(pickedImageUri!!) ?: "image/jpeg"
                                            val part = MultipartBody.Part.createFormData(
                                                "image",
                                                "snnx_${savedProd.id}.jpg",
                                                bytes.toRequestBody(mime.toMediaTypeOrNull()),
                                            )
                                            app.api.uploadProductImage(savedProd.id, part)
                                        }
                                    }
                                    onSaved(savedProd)
                                } else {
                                    msg = "Failed (HTTP ${res.code()}): ${res.errorBody()?.string()?.take(180) ?: res.message()}"
                                }
                            } catch (e: Exception) {
                                msg = "Error: ${e.message}"
                            } finally {
                                saving = false
                            }
                        }
                    },
                ) {
                    Text(if (saving) "Saving..." else if (existing == null) "Create Product" else "Save Changes", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                }
            }
        }
    }
}
