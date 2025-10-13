import android.Manifest
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.widget.Toast
import androidx.compose.animation.*
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.kharagedition.yiglychecker.domain.model.Document
import com.kharagedition.yiglychecker.presentation.screens.home.HomeViewModel
import com.kharagedition.yiglychecker.service.GrammarAccessibilityService
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    onProfileClick: () -> Unit,
    onDocumentClick: (String) -> Unit,
    onNewDocumentClick: () -> Unit,
    viewModel: HomeViewModel = hiltViewModel()
) {
    val state by viewModel.state.collectAsState()
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val colorScheme = MaterialTheme.colorScheme

    var showPermissionDialog by remember { mutableStateOf(false) }
    var hasOverlayPermission by remember { mutableStateOf(checkOverlayPermission(context)) }
    var hasAccessibilityPermission by remember { mutableStateOf(isAccessibilityServiceEnabled(context)) }

    val allPermissionsGranted = hasOverlayPermission && hasAccessibilityPermission

    // Real-time permission checking
    LaunchedEffect(Unit) {
        viewModel.loadDocuments()

        // Check permissions every second when dialog is open
        while (isActive) {
            hasOverlayPermission = checkOverlayPermission(context)
            hasAccessibilityPermission = isAccessibilityServiceEnabled(context)
            delay(1000) // Check every second
        }
    }

    // Listen to lifecycle events to refresh permissions when returning from settings
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                hasOverlayPermission = checkOverlayPermission(context)
                hasAccessibilityPermission = isAccessibilityServiceEnabled(context)
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)

        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    // Auto-dismiss dialog when all permissions are granted
    LaunchedEffect(hasOverlayPermission, hasAccessibilityPermission) {
        if (hasOverlayPermission && hasAccessibilityPermission && showPermissionDialog) {
            delay(500) // Small delay for better UX
            showPermissionDialog = false
            Toast.makeText(context, "✅ All permissions granted!", Toast.LENGTH_SHORT).show()
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        Scaffold(
            topBar = {
                TopAppBar(
                    title = {
                        Text(
                            "YiglyChecker",
                            fontWeight = FontWeight.Bold,
                            fontSize = 24.sp
                        )
                    },
                    actions = {
                        // Permission status indicator
                        Surface(
                            shape = CircleShape,
                            color = if (allPermissionsGranted) colorScheme.primary else colorScheme.error,
                            modifier = Modifier
                                .padding(end = 8.dp)
                                .size(12.dp)
                        ) {}

                        IconButton(onClick = onProfileClick) {
                            Icon(
                                Icons.Default.AccountCircle,
                                contentDescription = "Profile",
                                modifier = Modifier.size(32.dp)
                            )
                        }
                    },
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = colorScheme.primary,
                        titleContentColor = colorScheme.onPrimary,
                        actionIconContentColor = colorScheme.onPrimary
                    )
                )
            },
            floatingActionButton = {
                ExtendedFloatingActionButton(
                    onClick = onNewDocumentClick,
                    icon = { Icon(Icons.Default.Add, contentDescription = null) },
                    text = { Text("New Document") },
                    containerColor = colorScheme.primary,
                    contentColor = colorScheme.onPrimary
                )
            }
        ) { padding ->
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                // Permission Status Card
                item {
                    PermissionStatusCard(
                        overlayGranted = hasOverlayPermission,
                        accessibilityGranted = hasAccessibilityPermission,
                        onClick = {
                            if (!allPermissionsGranted) {
                                showPermissionDialog = true
                            } else {
                                Toast.makeText(context, "✅ All permissions granted!", Toast.LENGTH_SHORT).show()
                            }
                        }
                    )
                }

                // Statistics Card
                item {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(16.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = colorScheme.primaryContainer
                        )
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(20.dp),
                            horizontalArrangement = Arrangement.SpaceAround
                        ) {
                            StatItem("Documents", "${state.documents.size}")
                            StatItem("Words", "12.5K")
                            StatItem("Corrections", "234")
                        }
                    }
                }

                // Quick Actions
                item {
                    Text(
                        text = "Quick Actions",
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(vertical = 8.dp),
                        color = colorScheme.onBackground
                    )
                }

                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        QuickActionCard(
                            title = "Enable Assistant",
                            icon = Icons.Default.Settings,
                            modifier = Modifier.weight(1f),
                            onClick = {
                                if (!allPermissionsGranted) {
                                    showPermissionDialog = true
                                } else {
                                    Toast.makeText(context, "Assistant is active!", Toast.LENGTH_SHORT).show()
                                }
                            }
                        )
                        QuickActionCard(
                            title = "Grammar Check",
                            icon = Icons.Default.Check,
                            modifier = Modifier.weight(1f),
                            onClick = { }
                        )
                    }
                }

                // Recent Documents
                item {
                    Text(
                        text = "Recent Documents",
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(vertical = 8.dp),
                        color = colorScheme.onBackground
                    )
                }

                items(state.documents) { document ->
                    DocumentCard(
                        document = document,
                        onEditClick = { onDocumentClick(document.id) },
                        onDeleteClick = {
                            viewModel.deleteDocument(document.id)
                        }
                    )
                }

                if (state.documents.isEmpty() && !state.isLoading) {
                    item {
                        EmptyDocumentsView()
                    }
                }
            }
        }
    }

    // Permission Dialog with real-time updates
    if (showPermissionDialog) {
        PermissionSetupDialog(
            overlayGranted = hasOverlayPermission,
            accessibilityGranted = hasAccessibilityPermission,
            onDismiss = {
                showPermissionDialog = false
            },
            onOpenOverlaySettings = {
                openOverlaySettings(context)
            },
            onOpenAccessibilitySettings = {
                openAccessibilitySettings(context)
            }
        )
    }
}

@Composable
fun PermissionStatusCard(
    overlayGranted: Boolean,
    accessibilityGranted: Boolean,
    onClick: () -> Unit
) {
    val allGranted = overlayGranted && accessibilityGranted
    val colorScheme = MaterialTheme.colorScheme

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(
            containerColor = if (allGranted)
                colorScheme.primaryContainer
            else
                colorScheme.errorContainer
        )
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(20.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    if (allGranted) Icons.Default.CheckCircle else Icons.Default.Warning,
                    contentDescription = null,
                    tint = if (allGranted) colorScheme.primary else colorScheme.error,
                    modifier = Modifier.size(40.dp)
                )

                Spacer(modifier = Modifier.width(16.dp))

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = if (allGranted) "All Permissions Granted ✓" else "Setup Required",
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (allGranted) colorScheme.onPrimaryContainer else colorScheme.onErrorContainer
                    )
                    Text(
                        text = if (allGranted)
                            "Assistant is ready to use"
                        else
                            "Tap to complete setup",
                        fontSize = 14.sp,
                        color = colorScheme.onSurfaceVariant
                    )
                }
            }

            if (!allGranted) {
                Spacer(modifier = Modifier.height(16.dp))

                PermissionItem(
                    title = "Display Over Apps",
                    granted = overlayGranted
                )

                Spacer(modifier = Modifier.height(8.dp))

                PermissionItem(
                    title = "Accessibility Service",
                    granted = accessibilityGranted
                )
            }
        }
    }
}

@Composable
fun PermissionItem(title: String, granted: Boolean) {
    val colorScheme = MaterialTheme.colorScheme

    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            if (granted) Icons.Default.CheckCircle else Icons.Default.Cancel,
            contentDescription = null,
            tint = if (granted) colorScheme.primary else colorScheme.onSurfaceVariant,
            modifier = Modifier.size(20.dp)
        )
        Spacer(modifier = Modifier.width(8.dp))
        Text(
            text = title,
            fontSize = 14.sp,
            color = if (granted) colorScheme.primary else colorScheme.onSurfaceVariant
        )
    }
}

@Composable
fun PermissionSetupDialog(
    overlayGranted: Boolean,
    accessibilityGranted: Boolean,
    onDismiss: () -> Unit,
    onOpenOverlaySettings: () -> Unit,
    onOpenAccessibilitySettings: () -> Unit
) {
    val allGranted = overlayGranted && accessibilityGranted
    val colorScheme = MaterialTheme.colorScheme

    AlertDialog(
        onDismissRequest = onDismiss,
        icon = {
            Icon(
                if (allGranted) Icons.Default.CheckCircle else Icons.Default.Settings,
                contentDescription = null,
                tint = colorScheme.primary,
                modifier = Modifier.size(48.dp)
            )
        },
        title = {
            Text(
                text = if (allGranted) "Setup Complete!" else "Permission Setup",
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold
            )
        },
        text = {
            Column {
                if (!allGranted) {
                    Text("Please grant the following permissions to use YiglyChecker:")
                    Spacer(modifier = Modifier.height(20.dp))
                } else {
                    Text(
                        "All permissions have been granted successfully!",
                        color = colorScheme.primary,
                        fontWeight = FontWeight.Medium
                    )
                    Spacer(modifier = Modifier.height(20.dp))
                }

                // Only show overlay permission button if not granted
                AnimatedVisibility(
                    visible = !overlayGranted,
                    enter = expandVertically() + fadeIn(),
                    exit = shrinkVertically() + fadeOut()
                ) {
                    Column {
                        Button(
                            onClick = onOpenOverlaySettings,
                            modifier = Modifier.fillMaxWidth(),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = colorScheme.primary
                            )
                        ) {
                            Icon(Icons.Default.Settings, contentDescription = null)
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("1. Enable Display Over Apps")
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            "Allows the assistant overlay to appear",
                            fontSize = 12.sp,
                            color = colorScheme.onSurfaceVariant
                        )
                        Spacer(modifier = Modifier.height(16.dp))
                    }
                }

                // Show checkmark if overlay permission is granted
                AnimatedVisibility(
                    visible = overlayGranted,
                    enter = expandVertically() + fadeIn(),
                    exit = shrinkVertically() + fadeOut()
                ) {
                    Column {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Icon(
                                Icons.Default.CheckCircle,
                                contentDescription = null,
                                tint = colorScheme.primary,
                                modifier = Modifier.size(24.dp)
                            )
                            Spacer(modifier = Modifier.width(12.dp))
                            Text(
                                "✓ Display Over Apps",
                                color = colorScheme.primary,
                                fontWeight = FontWeight.Medium,
                                fontSize = 16.sp
                            )
                        }
                        Spacer(modifier = Modifier.height(16.dp))
                    }
                }

                // Only show accessibility permission button if not granted
                AnimatedVisibility(
                    visible = !accessibilityGranted,
                    enter = expandVertically() + fadeIn(),
                    exit = shrinkVertically() + fadeOut()
                ) {
                    Column {
                        Button(
                            onClick = onOpenAccessibilitySettings,
                            modifier = Modifier.fillMaxWidth(),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = colorScheme.primary
                            )
                        ) {
                            Icon(Icons.Default.Accessibility, contentDescription = null)
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                if (!overlayGranted) "2. Enable Accessibility"
                                else "1. Enable Accessibility"
                            )
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            "Detects text changes for grammar checking",
                            fontSize = 12.sp,
                            color = colorScheme.onSurfaceVariant
                        )
                    }
                }

                // Show checkmark if accessibility permission is granted
                AnimatedVisibility(
                    visible = accessibilityGranted,
                    enter = expandVertically() + fadeIn(),
                    exit = shrinkVertically() + fadeOut()
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(
                            Icons.Default.CheckCircle,
                            contentDescription = null,
                            tint = colorScheme.primary,
                            modifier = Modifier.size(24.dp)
                        )
                        Spacer(modifier = Modifier.width(12.dp))
                        Text(
                            "✓ Accessibility Service",
                            color = colorScheme.primary,
                            fontWeight = FontWeight.Medium,
                            fontSize = 16.sp
                        )
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = onDismiss,
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (allGranted) colorScheme.primary else colorScheme.surfaceVariant
                )
            ) {
                Text(if (allGranted) "Done" else "Close")
            }
        },
        dismissButton = {
            if (!allGranted) {
                TextButton(onClick = onDismiss) {
                    Text("Later")
                }
            }
        }
    )
}

@Composable
fun StatItem(label: String, value: String) {
    val colorScheme = MaterialTheme.colorScheme

    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            text = value,
            fontSize = 24.sp,
            fontWeight = FontWeight.Bold,
            color = colorScheme.onSecondary
        )
        Text(
            text = label,
            fontSize = 12.sp,
            color = colorScheme.onSurfaceVariant
        )
    }
}

@Composable
fun QuickActionCard(
    title: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme

    Card(
        modifier = modifier
            .height(100.dp)
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(
            containerColor = colorScheme.surface
        ),
        elevation = CardDefaults.cardElevation(4.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Icon(
                icon,
                contentDescription = null,
                tint = colorScheme.primary,
                modifier = Modifier.size(32.dp)
            )
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = title,
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
                color = colorScheme.onSurface
            )
        }
    }
}

@Composable
fun DocumentCard(
    document: Document,
    onEditClick: () -> Unit,
    onDeleteClick: () -> Unit
) {
    var showDeleteDialog by remember { mutableStateOf(false) }
    val colorScheme = MaterialTheme.colorScheme

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onEditClick),
        shape = RoundedCornerShape(12.dp),
        elevation = CardDefaults.cardElevation(2.dp),
        colors = CardDefaults.cardColors(
            containerColor = colorScheme.surface
        )
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = document.title.ifEmpty { "Untitled Document" },
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                    color = colorScheme.onSurface
                )

                Row(
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (document.corrections > 0) {
                        Surface(
                            shape = CircleShape,
                            color = colorScheme.errorContainer
                        ) {
                            Text(
                                text = "${document.corrections}",
                                color = colorScheme.onErrorContainer,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                            )
                        }
                    }

                    IconButton(
                        onClick = { showDeleteDialog = true },
                        modifier = Modifier.size(32.dp)
                    ) {
                        Icon(
                            Icons.Default.Delete,
                            contentDescription = "Delete",
                            tint = colorScheme.error,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = document.preview.ifEmpty { "No content yet" },
                fontSize = 14.sp,
                color = colorScheme.onSurfaceVariant,
                maxLines = 2
            )

            Spacer(modifier = Modifier.height(8.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Last edited: ${document.getFormattedLastEdited()}",
                    fontSize = 12.sp,
                    color = colorScheme.onSurfaceVariant
                )

                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        Icons.Default.Edit,
                        contentDescription = null,
                        tint = colorScheme.primary,
                        modifier = Modifier.size(16.dp)
                    )
                    Text(
                        text = "Edit",
                        fontSize = 12.sp,
                        color = colorScheme.primary,
                        fontWeight = FontWeight.Medium
                    )
                }
            }
        }
    }

    // Delete Confirmation Dialog
    if (showDeleteDialog) {
        AlertDialog(
            onDismissRequest = { showDeleteDialog = false },
            icon = {
                Icon(
                    Icons.Default.Delete,
                    contentDescription = null,
                    tint = colorScheme.error
                )
            },
            title = { Text("Delete Document?") },
            text = {
                Text("Are you sure you want to delete \"${document.title.ifEmpty { "Untitled Document" }}\"? This action cannot be undone.")
            },
            confirmButton = {
                Button(
                    onClick = {
                        showDeleteDialog = false
                        onDeleteClick()
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = colorScheme.error
                    )
                ) {
                    Text("Delete")
                }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteDialog = false }) {
                    Text("Cancel")
                }
            }
        )
    }
}

@Composable
fun EmptyDocumentsView() {
    val colorScheme = MaterialTheme.colorScheme

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 48.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Icon(
            Icons.Default.Description,
            contentDescription = null,
            modifier = Modifier.size(80.dp),
            tint = colorScheme.onSurfaceVariant.copy(alpha = 0.3f)
        )
        Spacer(modifier = Modifier.height(16.dp))
        Text(
            text = "No Documents Yet",
            fontSize = 20.sp,
            fontWeight = FontWeight.Bold,
            color = colorScheme.onSurfaceVariant
        )
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            text = "Tap the + button to create your first document",
            fontSize = 14.sp,
            color = colorScheme.onSurfaceVariant,
            textAlign = androidx.compose.ui.text.style.TextAlign.Center
        )
    }
}

// Helper Functions
fun checkOverlayPermission(context: Context): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        Settings.canDrawOverlays(context)
    } else {
        true
    }
}

fun isAccessibilityServiceEnabled(context: Context): Boolean {
    val service = "${context.packageName}/${GrammarAccessibilityService::class.java.canonicalName}"
    val enabledServices = Settings.Secure.getString(
        context.contentResolver,
        Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
    )
    return enabledServices?.contains(service) == true
}

fun openOverlaySettings(context: Context) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val intent = Intent(
            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
            Uri.parse("package:${context.packageName}")
        )
        context.startActivity(intent)
    }
}

fun openAccessibilitySettings(context: Context) {
    val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
    context.startActivity(intent)
}