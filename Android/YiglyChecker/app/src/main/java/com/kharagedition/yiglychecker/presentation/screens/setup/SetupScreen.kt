package com.kharagedition.yiglychecker.presentation.screens.setup

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.kharagedition.yiglychecker.data.analytics.Analytics
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.presentation.components.AccessibilityConsentDialog
import com.kharagedition.yiglychecker.presentation.components.YiglyButton
import com.kharagedition.yiglychecker.presentation.components.openAccessibilitySettingsWithConsent
import com.kharagedition.yiglychecker.ui.theme.extra
import com.kharagedition.yiglychecker.utils.isAccessibilityServiceEnabled

/**
 * First-run setup: one step, turning Yigly on in Accessibility. The step turns into a green tick the
 * moment the user comes back with it switched on.
 */
@Composable
fun SetupScreen(
    onContinue: () -> Unit,
    onSkip: () -> Unit
) {
    val context = LocalContext.current
    var accessibilityOn by remember { mutableStateOf(isAccessibilityServiceEnabled(context)) }
    var showConsent by remember { mutableStateOf(false) }

    // The user comes back from the Accessibility settings: look again.
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        val on = isAccessibilityServiceEnabled(context)
        if (on && !accessibilityOn) Analytics.track("assistant_permission_granted", mapOf("permission" to "accessibility"))
        accessibilityOn = on
    }

    val progress by animateFloatAsState(if (accessibilityOn) 1f else 0.5f, tween(500), label = "setupProgress")

    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .padding(horizontal = 24.dp, vertical = 12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().height(44.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = stringResource(R.string.s_setup_step, 1, 2),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                TextButton(onClick = onSkip) {
                    Text(stringResource(R.string.s_skip_now), color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }

            Box(
                Modifier
                    .padding(top = 8.dp, bottom = 32.dp)
                    .fillMaxWidth()
                    .height(6.dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.surfaceVariant)
            ) {
                Box(
                    Modifier
                        .fillMaxWidth(progress)
                        .fillMaxHeight()
                        .clip(CircleShape)
                        .background(MaterialTheme.colorScheme.primary)
                )
            }

            Text(
                text = stringResource(R.string.s_setup_title),
                style = MaterialTheme.typography.headlineMedium
            )
            Text(
                text = stringResource(R.string.s_setup_sub),
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 8.dp, bottom = 28.dp)
            )

            StepCard(done = accessibilityOn, onOpenSettings = { showConsent = true })

            Spacer(Modifier.weight(1f))

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(16.dp))
                    .padding(16.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Icon(Icons.Filled.Lock, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(20.dp))
                Text(
                    text = stringResource(R.string.s_setup_privacy),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            AnimatedContent(
                targetState = accessibilityOn,
                transitionSpec = { fadeIn(tween(200)) togetherWith fadeOut(tween(150)) },
                label = "setupCta",
                modifier = Modifier.padding(top = 16.dp)
            ) { done ->
                YiglyButton(
                    text = stringResource(if (done) R.string.s_continue else R.string.s_skip_now),
                    onClick = if (done) onContinue else onSkip,
                    modifier = Modifier.fillMaxWidth(),
                    container = if (done) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant,
                    content = if (done) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface
                )
            }
        }
    }

    if (showConsent) {
        AccessibilityConsentDialog(
            onDismiss = { showConsent = false },
            onConfirm = {
                showConsent = false
                openAccessibilitySettingsWithConsent(context)
            }
        )
    }
}

@Composable
private fun StepCard(done: Boolean, onOpenSettings: () -> Unit) {
    val borderColor by androidx.compose.animation.animateColorAsState(
        if (done) MaterialTheme.extra.success else MaterialTheme.colorScheme.primary,
        tween(300),
        label = "stepBorder"
    )
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .animateContentSize()
            .clip(RoundedCornerShape(18.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(2.dp, borderColor, RoundedCornerShape(18.dp))
            .padding(18.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // The number turns into a tick.
        Box(
            modifier = Modifier
                .size(36.dp)
                .clip(CircleShape)
                .background(if (done) MaterialTheme.extra.success else MaterialTheme.colorScheme.primaryContainer),
            contentAlignment = Alignment.Center
        ) {
            AnimatedContent(
                targetState = done,
                transitionSpec = { (fadeIn(tween(200)) + scaleIn(tween(250))) togetherWith (fadeOut(tween(100)) + scaleOut(tween(100))) },
                label = "stepMark"
            ) { isDone ->
                if (isDone) {
                    Icon(Icons.Filled.Check, null, tint = androidx.compose.ui.graphics.Color.White, modifier = Modifier.size(20.dp))
                } else {
                    Text("1", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
                }
            }
        }
        Column(Modifier.weight(1f)) {
            Text(stringResource(R.string.s_setup_a11y_title), style = MaterialTheme.typography.titleMedium)
            Text(
                text = stringResource(R.string.s_setup_a11y_desc),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 4.dp, bottom = if (done) 0.dp else 14.dp)
            )
            if (!done) {
                YiglyButton(
                    text = stringResource(R.string.s_open_settings),
                    onClick = onOpenSettings,
                    modifier = Modifier.height(46.dp)
                )
            }
        }
    }
}
