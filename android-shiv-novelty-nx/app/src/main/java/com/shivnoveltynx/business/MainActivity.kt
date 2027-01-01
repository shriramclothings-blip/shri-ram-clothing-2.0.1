package com.shivnoveltynx.business

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.shivnoveltynx.business.data.model.VerifiedProduct
import com.shivnoveltynx.business.ui.screens.*
import com.shivnoveltynx.business.ui.theme.MonoColors
import com.shivnoveltynx.business.ui.theme.SnnxTheme
import com.shivnoveltynx.business.updater.GitHubReleaseUpdater
import com.shivnoveltynx.business.data.model.ReleaseInfo
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.launch

private data class NavTab(val key: String, val label: String, val icon: ImageVector)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = application as SnnxApp

        setContent {
            SnnxTheme {
                var loggedIn by remember { mutableStateOf(!app.tokenStore.token.isNullOrBlank()) }
                if (!loggedIn) {
                    LoginScreen(onLoginSuccess = { loggedIn = true })
                } else {
                    MainBusinessShell(
                        onLogout = {
                            app.tokenStore.clearSession()
                            loggedIn = false
                        }
                    )
                }
            }
        }
    }
}

@Composable
private fun MainBusinessShell(onLogout: () -> Unit) {
    val ctx = LocalContext.current
    val app = ctx.applicationContext as SnnxApp
    val scope = rememberCoroutineScope()

    val tabs = remember {
        listOf(
            NavTab("dashboard", "Dashboard", Icons.Outlined.Home),
            NavTab("scanner", "Scanner", Icons.Outlined.QrCodeScanner),
            NavTab("products", "Products", Icons.Outlined.Inventory2),
            NavTab("inventory", "Inventory", Icons.Outlined.Analytics),
            NavTab("more", "More", Icons.Outlined.MoreHoriz),
        )
    }

    var currentRoute by remember { mutableStateOf("dashboard") }
    var activeProduct by remember { mutableStateOf<VerifiedProduct?>(null) }
    var editingProduct by remember { mutableStateOf<VerifiedProduct?>(null) }
    var availableUpdate by remember { mutableStateOf<ReleaseInfo?>(null) }
    var updateInstalling by remember { mutableStateOf(false) }
    var updateError by remember { mutableStateOf<String?>(null) }

    // Automatic live update check on launch (Backend + Direct GitHub Releases fallback)
    LaunchedEffect(Unit) {
        val backendRel = runCatching { app.api.checkLatestRelease().body() }.getOrNull()
        val rel = if (backendRel?.available == true) backendRel else GitHubReleaseUpdater.fetchLatestDirectlyFromGitHub()
        if (rel?.available == true && GitHubReleaseUpdater.isNewerVersion(rel.version)) {
            availableUpdate = rel
        }
    }

    val showBottomBar = currentRoute in setOf("dashboard", "scanner", "products", "inventory", "more")

    Scaffold(
        containerColor = MonoColors.SoftGrey,
        bottomBar = {
            if (showBottomBar) {
                NavigationBar(containerColor = Color.White, contentColor = MonoColors.InkBlack) {
                    tabs.forEach { tab ->
                        val selected = currentRoute == tab.key
                        NavigationBarItem(
                            selected = selected,
                            onClick = { currentRoute = tab.key },
                            icon = { Icon(tab.icon, contentDescription = tab.label) },
                            label = { Text(tab.label, fontSize = 10.sp, fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium) },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = Color.White,
                                selectedTextColor = MonoColors.InkBlack,
                                indicatorColor = MonoColors.InkBlack,
                                unselectedIconColor = MonoColors.MutedText,
                                unselectedTextColor = MonoColors.MutedText,
                            ),
                        )
                    }
                }
            }
        },
    ) { padding ->
        Box(modifier = Modifier.padding(padding)) {
            when (currentRoute) {
                "dashboard" -> DashboardScreen(
                    onOpenAlerts = { currentRoute = "alerts" },
                    onOpenOrders = { currentRoute = "orders" },
                    onOpenProducts = { currentRoute = "products" },
                    onOpenInventory = { currentRoute = "inventory" },
                    onOpenCustomers = { currentRoute = "customers" },
                    onOpenInvoices = { currentRoute = "invoices" },
                    onOpenAi = { currentRoute = "ai" },
                )
                "scanner" -> ScannerScreen(
                    onOpenLabelStudio = { p -> activeProduct = p; currentRoute = "label" }
                )
                "products" -> ProductsScreen(
                    onAddProduct = { editingProduct = null; currentRoute = "product_editor" },
                    onEditProduct = { p -> editingProduct = p; currentRoute = "product_editor" },
                    onOpenLabel = { p -> activeProduct = p; currentRoute = "label" },
                    onOpenTimeline = { p -> activeProduct = p; currentRoute = "timeline" },
                    onOpenScanner = { currentRoute = "scanner" },
                )
                "product_editor", "add_product" -> ProductEditorScreen(
                    existing = if (currentRoute == "add_product") null else editingProduct,
                    onBack = { currentRoute = "products" },
                    onSaved = { currentRoute = "products" },
                )
                "inventory" -> InventoryScreen(
                    onOpenScanner = { currentRoute = "scanner" },
                    onOpenDuplicates = { currentRoute = "duplicates" },
                    onOpenAudit = { currentRoute = "audit" },
                )
                "more" -> MoreHubScreen(onNavigate = { currentRoute = it }, onLogout = onLogout)
                "label" -> LabelStudioScreen(
                    product = activeProduct ?: VerifiedProduct(name = "Product", sku = "SNX-001"),
                    onBack = { currentRoute = "products" },
                )
                "timeline" -> ProductTimelineScreen(
                    product = activeProduct ?: VerifiedProduct(name = "Product", sku = "SNX-001"),
                    onBack = { currentRoute = "products" },
                )
                "orders" -> OrdersScreen(onBack = { currentRoute = "more" })
                "customers" -> CustomersScreen(onBack = { currentRoute = "more" })
                "invoices" -> InvoicesScreen(onBack = { currentRoute = "more" })
                "alerts" -> AlertsScreen(onBack = { currentRoute = "more" })
                "ai" -> AiAssistantScreen(onBack = { currentRoute = "more" })
                "audit" -> AuditModeScreen(onBack = { currentRoute = "more" })
                "duplicates" -> DuplicatesScreen(onBack = { currentRoute = "inventory" })
                "staff_activity" -> StaffActivityScreen(onBack = { currentRoute = "more" })
                "updates" -> UpdatesScreen(onBack = { currentRoute = "more" })
            }
        }
    }

    if (availableUpdate != null) {
        val rel = availableUpdate!!
        AlertDialog(
            onDismissRequest = { if (!updateInstalling) availableUpdate = null },
            containerColor = Color.White,
            titleContentColor = MonoColors.InkBlack,
            textContentColor = MonoColors.InkBlack,
            title = { Text("Update Available: v${rel.version}", fontWeight = FontWeight.Black, fontSize = 17.sp) },
            text = {
                androidx.compose.foundation.layout.Column {
                    Text(
                        rel.releaseNotes?.takeIf { it.isNotBlank() } ?: "A new version of Shiv Novelty NX Business is ready to install.",
                        fontSize = 13.sp,
                        color = MonoColors.SlateText,
                    )
                    if (updateError != null) {
                        androidx.compose.foundation.layout.Spacer(androidx.compose.ui.Modifier.padding(top = 8.dp))
                        Text(updateError!!, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MonoColors.InkBlack)
                    }
                }
            },
            confirmButton = {
                Button(
                    enabled = !updateInstalling,
                    colors = ButtonDefaults.buttonColors(containerColor = MonoColors.InkBlack, contentColor = Color.White),
                    onClick = {
                        updateInstalling = true
                        updateError = null
                        scope.launch {
                            GitHubReleaseUpdater.downloadAndVerifyApk(ctx, rel)
                                .onSuccess { file ->
                                    GitHubReleaseUpdater.launchInstaller(ctx, file)
                                        .onFailure { updateError = it.message }
                                        .onSuccess { availableUpdate = null }
                                }
                                .onFailure { updateError = it.message }
                            updateInstalling = false
                        }
                    },
                ) { Text(if (updateInstalling) "Downloading..." else "Install Update", fontWeight = FontWeight.Bold) }
            },
            dismissButton = {
                TextButton(enabled = !updateInstalling, onClick = { availableUpdate = null }) {
                    Text("Later", color = MonoColors.InkBlack, fontWeight = FontWeight.Bold)
                }
            },
        )
    }
}
