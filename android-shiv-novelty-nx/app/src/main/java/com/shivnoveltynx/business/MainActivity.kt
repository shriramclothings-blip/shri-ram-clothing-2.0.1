package com.shivnoveltynx.business

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.shivnoveltynx.business.data.model.ReleaseInfo
import com.shivnoveltynx.business.data.model.VerifiedProduct
import com.shivnoveltynx.business.ui.screens.*
import com.shivnoveltynx.business.ui.theme.MonoColors
import com.shivnoveltynx.business.ui.theme.SnnxTheme
import com.shivnoveltynx.business.ui.theme.monoOutlinedBorder
import com.shivnoveltynx.business.ui.theme.monoOutlinedButtonColors
import com.shivnoveltynx.business.ui.theme.monoPrimaryButtonColors
import com.shivnoveltynx.business.updater.GitHubReleaseUpdater
import kotlinx.coroutines.launch
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

private data class NavTab(val key: String, val label: String, val icon: ImageVector)

class MainActivity : ComponentActivity() {
    companion object {
        // Strictly check for updates EXACTLY ONCE per app launch (not on login/logout/tab switch/rotation)
        private val hasScannedUpdateThisLaunch = AtomicBoolean(false)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = application as SnnxApp

        setContent {
            SnnxTheme {
                val ctx = LocalContext.current
                val scope = rememberCoroutineScope()

                var loggedIn by remember { mutableStateOf(!app.tokenStore.token.isNullOrBlank()) }
                var availableUpdate by remember { mutableStateOf<ReleaseInfo?>(null) }
                var showUpdateDialog by remember { mutableStateOf(false) }
                var showTopBanner by remember { mutableStateOf(false) }
                var updateInstalling by remember { mutableStateOf(false) }
                var downloadPercent by remember { mutableStateOf(0) }
                var updateError by remember { mutableStateOf<String?>(null) }
                var cachedApkFile by remember { mutableStateOf<File?>(null) }

                // Automatic ONCE-PER-LAUNCH update scan (works on both Login & Dashboard!)
                LaunchedEffect(Unit) {
                    if (hasScannedUpdateThisLaunch.compareAndSet(false, true)) {
                        val backendRel = runCatching { app.api.checkLatestRelease().body() }.getOrNull()
                        val rel = if (backendRel?.available == true) backendRel else GitHubReleaseUpdater.fetchLatestDirectlyFromGitHub()
                        if (rel?.available == true && GitHubReleaseUpdater.isNewerVersion(rel.version)) {
                            availableUpdate = rel
                            showTopBanner = true
                            showUpdateDialog = true
                        }
                    }
                }

                fun triggerInstall() {
                    val rel = availableUpdate ?: return
                    updateInstalling = true
                    updateError = null
                    scope.launch {
                        val existingFile = cachedApkFile
                        if (existingFile != null && existingFile.exists()) {
                            GitHubReleaseUpdater.launchInstaller(ctx, existingFile)
                                .onSuccess { showUpdateDialog = false }
                                .onFailure { updateError = it.message }
                            updateInstalling = false
                            return@launch
                        }
                        downloadPercent = 0
                        GitHubReleaseUpdater.downloadAndVerifyApk(ctx, rel) { pct, _, _ ->
                            downloadPercent = pct
                        }
                            .onSuccess { file ->
                                cachedApkFile = file
                                GitHubReleaseUpdater.launchInstaller(ctx, file)
                                    .onSuccess { showUpdateDialog = false }
                                    .onFailure { updateError = it.message }
                            }
                            .onFailure { updateError = it.message }
                        updateInstalling = false
                    }
                }

                Column(modifier = Modifier.fillMaxSize()) {
                    // Persistent crisp top-of-screen update notification banner whenever a new release is detected
                    if (availableUpdate != null && showTopBanner) {
                        val rel = availableUpdate!!
                        Surface(
                            color = MonoColors.InkBlack,
                            contentColor = Color.White,
                            modifier = Modifier.fillMaxWidth().statusBarsPadding(),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Icon(Icons.Outlined.SystemUpdate, contentDescription = null, tint = MonoColors.DarkMuted, modifier = Modifier.size(20.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        "Update Available · v${rel.version}",
                                        color = Color.White,
                                        fontWeight = FontWeight.ExtraBold,
                                        fontSize = 12.sp,
                                    )
                                    Text(
                                        if (updateInstalling) "Downloading ($downloadPercent%)..." else "Tap to download & install",
                                        color = MonoColors.DarkMuted,
                                        fontSize = 11.sp,
                                    )
                                }
                                Button(
                                    onClick = { showUpdateDialog = true },
                                    colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = MonoColors.InkBlack),
                                    shape = RoundedCornerShape(8.dp),
                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                                ) {
                                    Text("Update", fontSize = 11.sp, fontWeight = FontWeight.Black)
                                }
                                IconButton(
                                    onClick = { if (!updateInstalling) showTopBanner = false },
                                    modifier = Modifier.size(28.dp),
                                ) {
                                    Icon(Icons.Outlined.Close, contentDescription = "Dismiss", tint = MonoColors.DarkMuted, modifier = Modifier.size(16.dp))
                                }
                            }
                        }
                    }

                    Box(modifier = Modifier.weight(1f)) {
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

                // Auto-popup Update Modal Dialog
                if (availableUpdate != null && showUpdateDialog) {
                    val rel = availableUpdate!!
                    val sizeMb = if (rel.apkSize > 0) String.format("%.1f MB", rel.apkSize / (1024f * 1024f)) else null
                    AlertDialog(
                        onDismissRequest = { if (!updateInstalling) showUpdateDialog = false },
                        containerColor = Color.White,
                        titleContentColor = MonoColors.InkBlack,
                        textContentColor = MonoColors.InkBlack,
                        title = {
                            Column {
                                Text("Update Available: v${rel.version}", fontWeight = FontWeight.Black, fontSize = 17.sp, color = MonoColors.InkBlack)
                                Text(
                                    listOfNotNull("Current: v${BuildConfig.VERSION_NAME}", sizeMb).joinToString("  ·  "),
                                    fontSize = 11.sp,
                                    color = MonoColors.MutedText,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        },
                        text = {
                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text(
                                    rel.releaseNotes?.takeIf { it.isNotBlank() }
                                        ?: "A new signed version of Shiv Novelty NX Business is ready to install.",
                                    fontSize = 13.sp,
                                    color = MonoColors.SlateText,
                                )
                                if (updateInstalling) {
                                    LinearProgressIndicator(
                                        progress = { (downloadPercent / 100f).coerceIn(0f, 1f) },
                                        color = MonoColors.InkBlack,
                                        trackColor = MonoColors.ChipGrey,
                                        modifier = Modifier.fillMaxWidth().height(7.dp),
                                    )
                                    Text(
                                        "Downloading & verifying signature... $downloadPercent%",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = MonoColors.InkBlack,
                                    )
                                }
                                if (updateError != null) {
                                    Surface(
                                        color = MonoColors.SoftGrey,
                                        shape = RoundedCornerShape(8.dp),
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Text(
                                            updateError!!,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = MonoColors.ErrorRed,
                                            modifier = Modifier.padding(10.dp),
                                        )
                                    }
                                    rel.apkUrl?.let { url ->
                                        OutlinedButton(
                                            onClick = {
                                                runCatching {
                                                    ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                                                }
                                            },
                                            colors = monoOutlinedButtonColors(),
                                            border = monoOutlinedBorder(),
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(8.dp),
                                        ) {
                                            Text("Open Release in Browser", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MonoColors.InkBlack)
                                        }
                                    }
                                }
                            }
                        },
                        confirmButton = {
                            Button(
                                enabled = !updateInstalling,
                                colors = monoPrimaryButtonColors(),
                                shape = RoundedCornerShape(8.dp),
                                onClick = { triggerInstall() },
                            ) {
                                Text(
                                    when {
                                        updateInstalling -> "Downloading..."
                                        cachedApkFile?.exists() == true -> "Install Update"
                                        updateError != null -> "Retry Update"
                                        else -> "Download & Install"
                                    },
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        },
                        dismissButton = {
                            TextButton(
                                enabled = !updateInstalling,
                                colors = ButtonDefaults.textButtonColors(contentColor = MonoColors.InkBlack),
                                onClick = { showUpdateDialog = false },
                            ) {
                                Text("Later", fontWeight = FontWeight.Bold)
                            }
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun MainBusinessShell(onLogout: () -> Unit) {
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

    val showBottomBar = currentRoute in setOf("dashboard", "scanner", "products", "inventory", "more")

    Scaffold(
        containerColor = MonoColors.SoftGrey,
        bottomBar = {
            if (showBottomBar) {
                NavigationBar(
                    containerColor = Color.White,
                    contentColor = MonoColors.InkBlack,
                    modifier = Modifier.navigationBarsPadding(),
                ) {
                    tabs.forEach { tab ->
                        val selected = currentRoute == tab.key
                        NavigationBarItem(
                            selected = selected,
                            onClick = { currentRoute = tab.key },
                            icon = { Icon(tab.icon, contentDescription = tab.label) },
                            label = {
                                Text(
                                    tab.label,
                                    fontSize = 10.sp,
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                    color = if (selected) MonoColors.InkBlack else MonoColors.MutedText,
                                )
                            },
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
}
