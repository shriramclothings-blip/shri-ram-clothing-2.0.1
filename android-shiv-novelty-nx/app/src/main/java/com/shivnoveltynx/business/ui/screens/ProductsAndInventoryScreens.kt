package com.shivnoveltynx.business.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.shivnoveltynx.business.SnnxApp
import com.shivnoveltynx.business.data.model.InventoryOverviewResponse
import com.shivnoveltynx.business.data.model.ProductListItem
import com.shivnoveltynx.business.data.model.VerifiedProduct
import com.shivnoveltynx.business.ui.components.*
import com.shivnoveltynx.business.ui.theme.MonoColors
import kotlinx.coroutines.launch

@Composable
fun ProductsScreen(
    onOpenLabel: (VerifiedProduct) -> Unit,
    onOpenScanner: () -> Unit,
) {
    val ctx = LocalContext.current
    val app = ctx.applicationContext as SnnxApp
    val scope = rememberCoroutineScope()

    var search by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf("ALL") }
    var items by remember { mutableStateOf<List<ProductListItem>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }

    fun load(q: String = search) {
        loading = true
        scope.launch {
            runCatching { app.api.getProducts(q.ifBlank { null }) }.getOrNull()?.body()?.let { items = it }
            loading = false
        }
    }
    LaunchedEffect(Unit) { load("") }

    val filtered = remember(items, filter) {
        when (filter) {
            "IN_STOCK" -> items.filter { it.displayStock() > 5 }
            "LOW_STOCK" -> items.filter { it.displayStock() in 1..5 }
            "OUT" -> items.filter { it.displayStock() <= 0 }
            else -> items
        }
    }

    Column(modifier = Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar(
            title = "Products",
            subtitle = "${filtered.size} Shiv Novelty NX items",
            trailing = {
                IconButton(onClick = onOpenScanner) { Icon(Icons.Outlined.QrCodeScanner, null, tint = Color.White) }
            },
        )
        Column(modifier = Modifier.padding(14.dp)) {
            OutlinedTextField(
                value = search,
                onValueChange = { search = it; load(it) },
                placeholder = { Text("Search name, SKU, barcode...") },
                leadingIcon = { Icon(Icons.Outlined.Search, null) },
                singleLine = true,
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.fillMaxWidth().background(Color.White, RoundedCornerShape(10.dp)),
            )
            Spacer(Modifier.height(10.dp))
            Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("ALL" to "All", "IN_STOCK" to "In Stock", "LOW_STOCK" to "Low Stock", "OUT" to "Out of Stock").forEach { (k, lbl) ->
                    val sel = filter == k
                    Surface(
                        color = if (sel) MonoColors.InkBlack else Color.White,
                        shape = RoundedCornerShape(999.dp),
                        modifier = Modifier.clickable { filter = k },
                    ) {
                        Text(lbl, color = if (sel) Color.White else MonoColors.InkBlack, fontSize = 12.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp))
                    }
                }
            }
        }

        if (loading) {
            MonoLoadingBox("Loading products...")
        } else {
            LazyColumn(
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                items(filtered, key = { it.id }) { p ->
                    val stock = p.displayStock()
                    val status = when {
                        stock <= 0 -> "OUT OF STOCK"
                        stock <= 5 -> "LOW STOCK"
                        else -> "IN STOCK"
                    }
                    MonoCard(modifier = Modifier.fillMaxWidth()) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            AsyncImage(
                                model = p.displayImage(),
                                contentDescription = p.title,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.size(62.dp).background(MonoColors.SoftGrey, RoundedCornerShape(8.dp)),
                            )
                            Column(modifier = Modifier.weight(1f)) {
                                Text(p.title, fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1)
                                Text("SKU: ${p.sku ?: p.productCode ?: "SNX-${p.id}"}  •  Stock: $stock", fontFamily = FontFamily.Monospace, fontSize = 11.sp, color = MonoColors.MutedText)
                                Spacer(Modifier.height(4.dp))
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text("₹${p.price.toInt()}", fontWeight = FontWeight.Black, fontSize = 14.sp)
                                    if (p.mrp != null && p.mrp > p.price) {
                                        Text("₹${p.mrp.toInt()}", fontSize = 12.sp, color = MonoColors.MutedText, textDecoration = TextDecoration.LineThrough)
                                    }
                                    StatusPill(status)
                                }
                            }
                            IconButton(onClick = {
                                onOpenLabel(
                                    VerifiedProduct(
                                        id = p.id, name = p.title, sku = p.sku ?: p.productCode ?: "SNX-${p.id}",
                                        barcode = p.barcode, productCode = p.productCode ?: "SNX-${p.id}",
                                        sellingPrice = p.price, mrp = p.mrp ?: p.price,
                                        availableStock = stock, totalStock = stock, image = p.displayImage(),
                                    )
                                )
                            }) {
                                Icon(Icons.Outlined.QrCode2, null, tint = MonoColors.InkBlack)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun InventoryScreen(onOpenScanner: () -> Unit) {
    val ctx = LocalContext.current
    val app = ctx.applicationContext as SnnxApp
    val scope = rememberCoroutineScope()

    var data by remember { mutableStateOf<InventoryOverviewResponse?>(null) }
    var pendingCount by remember { mutableStateOf(0) }
    var loading by remember { mutableStateOf(true) }

    fun load() {
        loading = true
        scope.launch {
            runCatching { app.api.getInventoryOverview() }.getOrNull()?.body()?.let { data = it }
            pendingCount = app.offlineDb.pendingActionDao().count()
            loading = false
        }
    }
    LaunchedEffect(Unit) { load() }

    Column(modifier = Modifier.fillMaxSize().background(MonoColors.SoftGrey)) {
        MonoTopBar(
            title = "Inventory",
            subtitle = if (pendingCount > 0) "$pendingCount offline action(s) queued" else "Live synchronized stock",
            trailing = {
                Row {
                    IconButton(onClick = { load() }) { Icon(Icons.Outlined.Refresh, null, tint = Color.White) }
                    IconButton(onClick = onOpenScanner) { Icon(Icons.Outlined.QrCodeScanner, null, tint = Color.White) }
                }
            },
        )
        if (loading && data == null) {
            MonoLoadingBox("Loading live inventory...")
        } else {
            val s = data?.summary ?: InventoryOverviewResponse().summary
            val healthPct = if (s.totalStock > 0) ((s.availableStock * 100f) / s.totalStock).toInt().coerceIn(0, 100) else 0
            LazyColumn(contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                item {
                    MonoCard(modifier = Modifier.fillMaxWidth()) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Outlined.Inventory2, null, modifier = Modifier.size(30.dp))
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Total Stock", fontSize = 12.sp, color = MonoColors.MutedText)
                                Text("${s.totalStock}", fontWeight = FontWeight.Black, fontSize = 26.sp)
                            }
                            StatusPill("$healthPct%")
                        }
                        Spacer(Modifier.height(10.dp))
                        LinearProgressIndicator(
                            progress = { healthPct / 100f },
                            color = MonoColors.InkBlack,
                            trackColor = MonoColors.ChipGrey,
                            modifier = Modifier.fillMaxWidth().height(7.dp),
                        )
                    }
                }
                item {
                    MonoCard(modifier = Modifier.fillMaxWidth()) {
                        Text("Stock Overview", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                        Spacer(Modifier.height(8.dp))
                        OverviewRow("Available Stock", "${s.availableStock}")
                        OverviewRow("Low Stock Products", "${s.lowStockCount}")
                        OverviewRow("Out of Stock Products", "${s.outOfStockCount}")
                        OverviewRow("Reserved Stock", "${s.reservedStock}")
                        OverviewRow("Damaged Stock", "${s.damagedStock}")
                        OverviewRow("Inventory Value", "₹${s.inventoryValue.toLong()}")
                    }
                }
                if (!data?.attentionItems.isNullOrEmpty()) {
                    item { SectionHeader("Requires Attention") }
                    items(data!!.attentionItems, key = { it.id }) { a ->
                        MonoCard(modifier = Modifier.fillMaxWidth()) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(a.title, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                    Text("SKU: ${a.sku ?: a.productCode ?: "—"} · Min: ${a.minStockThreshold}", fontSize = 11.sp, color = MonoColors.MutedText)
                                }
                                StatusPill(if (a.availableStock <= 0) "OUT OF STOCK" else "${a.availableStock} LEFT")
                            }
                        }
                    }
                }
                if (!data?.recentTransactions.isNullOrEmpty()) {
                    item { SectionHeader("Recent Updates") }
                    items(data!!.recentTransactions, key = { it.id }) { tx ->
                        MonoCard(modifier = Modifier.fillMaxWidth()) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(tx.productTitle ?: "Product #${tx.productId}", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                    Text("${tx.actionType.uppercase()} · ${tx.reason ?: ""}", fontSize = 11.sp, color = MonoColors.MutedText)
                                }
                                Text("${if (tx.quantityDelta >= 0) "+" else ""}${tx.quantityDelta} Stock", fontWeight = FontWeight.ExtraBold, fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun OverviewRow(label: String, value: String) {
    Row(modifier = Modifier.fillMaxWidth().padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, fontSize = 13.sp, color = MonoColors.SlateText, modifier = Modifier.weight(1f))
        Text(value, fontSize = 14.sp, fontWeight = FontWeight.ExtraBold, color = MonoColors.InkBlack)
    }
}
