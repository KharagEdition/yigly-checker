package com.kharagedition.yiglychecker.presentation.screens.home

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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.google.accompanist.permissions.ExperimentalPermissionsApi
import com.google.accompanist.permissions.isGranted
import com.google.accompanist.permissions.rememberPermissionState
import com.google.accompanist.permissions.shouldShowRationale
import com.kharagedition.yiglychecker.service.GrammarAccessibilityService

@OptIn(ExperimentalMaterial3Api::class, ExperimentalPermissionsApi::class)
@Composable
fun HomeScreen(
    onProfileClick: () -> Unit,
    viewModel: HomeViewModel = viewModel()
) {
    val state by viewModel.state.collectAsState()
    val context = LocalContext.current
    var showPermissionDialog by remember { mutableStateOf(false) }

    // Check permissions
    var hasOverlayPermission by remember { mutableStateOf(checkOverlayPermission(context)) }
    var hasAccessibilityPermission by remember { mutableStateOf(isAccessibilityServiceEnabled(context)) }

    val allPermissionsGranted = hasOverlayPermission && hasAccessibilityPermission

    LaunchedEffect(Unit) {
        viewModel.loadDocuments()
    }

    // Refresh permissions when returning to screen
    DisposableEffect(Unit) {
        onDispose {
            hasOverlayPermission = checkOverlayPermission(context)
            hasAccessibilityPermission = isAccessibilityServiceEnabled(context)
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
                            color = if (allPermissionsGranted) Color(0xFF00C853) else Color(0xFFFF6B6B),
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
                        containerColor = Color(0xFF00C853),
                        titleContentColor = Color.White,
                        actionIconContentColor = Color.White
                    )
                )
            },
            floatingActionButton = {
                ExtendedFloatingActionButton(
                    onClick = { /* Handle new document */ },
                    icon = { Icon(Icons.Default.Add, contentDescription = null) },
                    text = { Text("New Document") },
                    containerColor = Color(0xFF00C853),
                    contentColor = Color.White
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
                            containerColor = Color(0xFF00C853).copy(alpha = 0.1f)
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
                        modifier = Modifier.padding(vertical = 8.dp)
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
                                hasOverlayPermission = checkOverlayPermission(context)
                                hasAccessibilityPermission = isAccessibilityServiceEnabled(context)
                                if (!allPermissionsGranted) {
                                    showPermissionDialog = true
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
                        modifier = Modifier.padding(vertical = 8.dp)
                    )
                }

                items(state.documents) { document ->
                    DocumentCard(
                        title = document.title,
                        preview = document.preview,
                        lastEdited = document.lastEdited,
                        corrections = document.corrections
                    )
                }
            }
        }
    }

    // Permission Dialog
    if (showPermissionDialog) {
        PermissionSetupDialog(
            overlayGranted = hasOverlayPermission,
            accessibilityGranted = hasAccessibilityPermission,
            onDismiss = {
                showPermissionDialog = false
                hasOverlayPermission = checkOverlayPermission(context)
                hasAccessibilityPermission = isAccessibilityServiceEnabled(context)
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

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(
            containerColor = if (allGranted)
                Color(0xFF00C853).copy(alpha = 0.1f)
            else
                Color(0xFFFF6B6B).copy(alpha = 0.1f)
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
                    tint = if (allGranted) Color(0xFF00C853) else Color(0xFFFF6B6B),
                    modifier = Modifier.size(40.dp)
                )

                Spacer(modifier = Modifier.width(16.dp))

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = if (allGranted) "All Permissions Granted ✓" else "Setup Required",
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (allGranted) Color(0xFF00C853) else Color(0xFFFF6B6B)
                    )
                    Text(
                        text = if (allGranted)
                            "Assistant is ready to use"
                        else
                            "Tap to complete setup",
                        fontSize = 14.sp,
                        color = Color.Gray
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
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            if (granted) Icons.Default.CheckCircle else Icons.Default.Cancel,
            contentDescription = null,
            tint = if (granted) Color(0xFF00C853) else Color.Gray,
            modifier = Modifier.size(20.dp)
        )
        Spacer(modifier = Modifier.width(8.dp))
        Text(
            text = title,
            fontSize = 14.sp,
            color = if (granted) Color(0xFF00C853) else Color.Gray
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
    AlertDialog(
        onDismissRequest = onDismiss,
        icon = {
            Icon(
                Icons.Default.Settings,
                contentDescription = null,
                tint = Color(0xFF00C853),
                modifier = Modifier.size(48.dp)
            )
        },
        title = {
            Text(
                text = "Permission Setup",
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold
            )
        },
        text = {
            Column {
                Text("Please grant the following permissions to use YiglyChecker:")

                Spacer(modifier = Modifier.height(20.dp))

                if (!overlayGranted) {
                    Button(
                        onClick = {
                            onOpenOverlaySettings()
                        },
                        modifier = Modifier.fillMaxWidth(),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFF00C853)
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
                        color = Color.Gray
                    )
                    Spacer(modifier = Modifier.height(16.dp))
                } else {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.CheckCircle, contentDescription = null, tint = Color(0xFF00C853))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("✓ Display Over Apps", color = Color(0xFF00C853))
                    }
                    Spacer(modifier = Modifier.height(16.dp))
                }

                if (!accessibilityGranted) {
                    Button(
                        onClick = {
                            onOpenAccessibilitySettings()
                        },
                        modifier = Modifier.fillMaxWidth(),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFF00C853)
                        )
                    ) {
                        Icon(Icons.Default.Accessibility, contentDescription = null)
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("2. Enable Accessibility")
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        "Detects text changes for grammar checking",
                        fontSize = 12.sp,
                        color = Color.Gray
                    )
                } else {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.CheckCircle, contentDescription = null, tint = Color(0xFF00C853))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("✓ Accessibility Service", color = Color(0xFF00C853))
                    }
                }
            }
        },
        confirmButton = {
            if (overlayGranted && accessibilityGranted) {
                Button(
                    onClick = onDismiss,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFF00C853)
                    )
                ) {
                    Text("Done")
                }
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Later")
            }
        }
    )
}

@Composable
fun StatItem(label: String, value: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            text = value,
            fontSize = 24.sp,
            fontWeight = FontWeight.Bold,
            color = Color(0xFF00C853)
        )
        Text(
            text = label,
            fontSize = 12.sp,
            color = Color.Gray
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
    Card(
        modifier = modifier
            .height(100.dp)
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface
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
                tint = Color(0xFF00C853),
                modifier = Modifier.size(32.dp)
            )
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = title,
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium
            )
        }
    }
}

@Composable
fun DocumentCard(
    title: String,
    preview: String,
    lastEdited: String,
    corrections: Int
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { },
        shape = RoundedCornerShape(12.dp),
        elevation = CardDefaults.cardElevation(2.dp)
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
                    text = title,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold
                )
                if (corrections > 0) {
                    Surface(
                        shape = CircleShape,
                        color = Color(0xFFFF6B6B).copy(alpha = 0.2f)
                    ) {
                        Text(
                            text = "$corrections",
                            color = Color(0xFFFF6B6B),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = preview,
                fontSize = 14.sp,
                color = Color.Gray,
                maxLines = 2
            )

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = "Last edited: $lastEdited",
                fontSize = 12.sp,
                color = Color.Gray
            )
        }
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