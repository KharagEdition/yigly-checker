package com.kharagedition.yiglychecker.presentation.screens.login

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import kotlinx.coroutines.delay
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.ClickableText
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.exceptions.GetCredentialException
import androidx.hilt.navigation.compose.hiltViewModel
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import com.google.firebase.auth.GoogleAuthProvider
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.data.local.AppLanguage
import com.kharagedition.yiglychecker.presentation.assistant.YiglyMark
import com.kharagedition.yiglychecker.ui.theme.TibetanFontFamily
import com.kharagedition.yiglychecker.utils.AppConstant
import kotlinx.coroutines.launch
import java.security.MessageDigest
import java.util.UUID

/**
 * Sign in. A small preview of the product (a Tibetan sentence with a mistake and the pill that
 * found it) sits above the headline, and one button signs in with Google.
 *
 * @param currentLanguage the app language now; [onLanguageChange] switches between English and Tibetan.
 */
@Composable
fun LoginScreen(
    onLoginSuccess: () -> Unit,
    currentLanguage: AppLanguage = AppLanguage.ENGLISH,
    onLanguageChange: (AppLanguage) -> Unit = {},
    viewModel: LoginViewModel = hiltViewModel()
) {
    val state by viewModel.state.collectAsState()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val uriHandler = LocalUriHandler.current
    val credentialManager = remember { CredentialManager.create(context) }

    LaunchedEffect(state.isLoggedIn) {
        if (state.isLoggedIn) onLoginSuccess()
    }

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
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    YiglyMark(size = 34.dp)
                    Text(stringResource(R.string.app_name), style = MaterialTheme.typography.titleMedium)
                }
                LanguageToggle(current = currentLanguage, onChange = onLanguageChange)
            }

            Box(modifier = Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                ProductPreview()
            }

            Text(
                text = stringResource(R.string.s_login_title),
                style = MaterialTheme.typography.headlineMedium,
                color = MaterialTheme.colorScheme.onBackground
            )
            Text(
                text = stringResource(R.string.s_login_subtitle),
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 10.dp, bottom = 28.dp)
            )

            OutlinedButton(
                onClick = {
                    scope.launch {
                        try {
                            val rawNonce = UUID.randomUUID().toString()
                            val digest = MessageDigest.getInstance("SHA-256").digest(rawNonce.toByteArray())
                            val hashedNonce = digest.fold("") { str, it -> str + "%02x".format(it) }

                            val option = GetGoogleIdOption.Builder()
                                .setFilterByAuthorizedAccounts(false)
                                .setServerClientId(context.getString(R.string.default_web_client_id))
                                .setNonce(hashedNonce)
                                .build()
                            val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
                            val result = credentialManager.getCredential(request = request, context = context)
                            handleSignIn(result, viewModel)
                        } catch (e: GetCredentialException) {
                            viewModel.handleError(e.message ?: "Sign-in cancelled")
                        } catch (e: Exception) {
                            viewModel.handleError("An unexpected error occurred")
                        }
                    }
                },
                enabled = !state.isLoading,
                modifier = Modifier.fillMaxWidth().height(56.dp),
                shape = RoundedCornerShape(14.dp),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
            ) {
                if (state.isLoading) {
                    CircularProgressIndicator(modifier = Modifier.size(24.dp), strokeWidth = 2.5.dp)
                } else {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Image(painterResource(R.drawable.ic_google), contentDescription = null, modifier = Modifier.size(20.dp))
                        Text(
                            stringResource(R.string.s_continue_google),
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.onBackground
                        )
                    }
                }
            }

            state.error?.let { error ->
                Spacer(Modifier.height(12.dp))
                ErrorCard(error = error, onDismiss = viewModel::clearError)
            }

            Spacer(Modifier.height(16.dp))
            TermsAndPrivacy(onOpen = uriHandler::openUri)
        }
    }
}

/** English | Tibetan, as two small pills. */
@Composable
private fun LanguageToggle(current: AppLanguage, onChange: (AppLanguage) -> Unit) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .padding(3.dp)
    ) {
        LanguagePill(stringResource(R.string.s_language_en), current == AppLanguage.ENGLISH) { onChange(AppLanguage.ENGLISH) }
        LanguagePill(stringResource(R.string.s_language_bo), current == AppLanguage.TIBETAN, tibetan = true) { onChange(AppLanguage.TIBETAN) }
    }
}

@Composable
private fun LanguagePill(label: String, selected: Boolean, tibetan: Boolean = false, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .height(32.dp)
            .clip(RoundedCornerShape(999.dp))
            .background(if (selected) MaterialTheme.colorScheme.surface else Color.Transparent)
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = label,
            style = if (tibetan) MaterialTheme.typography.bodyMedium.copy(fontFamily = TibetanFontFamily)
            else MaterialTheme.typography.labelMedium,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
            color = if (selected) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}

/**
 * A Tibetan sentence with a mistake underlined, and the pill that found it. The card rises in, then
 * the pill pops in a moment later.
 */
@Composable
private fun ProductPreview() {
    val rise = remember { Animatable(0f) }
    val pop = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        rise.animateTo(1f, tween(450))
    }
    LaunchedEffect(Unit) {
        delay(550)
        pop.animateTo(1f, spring(dampingRatio = 0.5f, stiffness = Spring.StiffnessMediumLow))
    }

    Box(modifier = Modifier.widthIn(max = 320.dp)) {
        Column(
            modifier = Modifier
                .graphicsLayer {
                    alpha = rise.value
                    translationY = (1f - rise.value) * 40.dp.toPx()
                    scaleX = 0.96f + 0.04f * rise.value
                    scaleY = 0.96f + 0.04f * rise.value
                }
                .shadow(14.dp, RoundedCornerShape(20.dp), spotColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.2f))
                .clip(RoundedCornerShape(20.dp))
                .background(MaterialTheme.colorScheme.surface)
                .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(20.dp))
                .padding(20.dp)
        ) {
            Text(
                text = stringResource(R.string.s_demo_label),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Text(
                text = buildAnnotatedString {
                    append("ཁྱེད་")
                    withStyle(SpanStyle(background = MaterialTheme.colorScheme.errorContainer, textDecoration = TextDecoration.Underline)) {
                        append("རངསྐུ་")
                    }
                    append("གཟུགས་བདེ་པོ་ཡིན་ནམ།")
                },
                style = MaterialTheme.typography.headlineSmall.copy(fontFamily = TibetanFontFamily, lineHeight = 44.sp),
                color = MaterialTheme.colorScheme.onSurface,
                modifier = Modifier.padding(top = 6.dp)
            )
        }

        // The pill that found it.
        Row(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(end = 0.dp)
                .graphicsLayer {
                    translationY = 28.dp.toPx()
                    translationX = 12.dp.toPx()
                }
                .scale(pop.value)
                .alpha(pop.value)
                .shadow(10.dp, RoundedCornerShape(999.dp))
                .clip(RoundedCornerShape(999.dp))
                .background(MaterialTheme.colorScheme.surface)
                .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(999.dp))
                .padding(start = 5.dp, end = 16.dp, top = 5.dp, bottom = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Box(Modifier.size(34.dp).background(MaterialTheme.colorScheme.error, CircleShape), contentAlignment = Alignment.Center) {
                Text("1", color = MaterialTheme.colorScheme.onError, fontWeight = FontWeight.Bold)
            }
            Column {
                Text(stringResource(R.string.a_type_punctuation), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(
                    "རང་",
                    style = MaterialTheme.typography.titleSmall.copy(fontFamily = TibetanFontFamily),
                    color = MaterialTheme.colorScheme.primary
                )
            }
        }
    }
}

@Composable
private fun ErrorCard(error: String, onDismiss: () -> Unit) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.errorContainer
    ) {
        Row(modifier = Modifier.padding(16.dp), verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f)) {
                Text(
                    stringResource(R.string.s_sign_in_failed),
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onErrorContainer
                )
                Text(
                    error,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onErrorContainer,
                    modifier = Modifier.padding(top = 4.dp)
                )
            }
            IconButton(onClick = onDismiss, modifier = Modifier.size(32.dp)) {
                Icon(Icons.Default.Close, contentDescription = null, tint = MaterialTheme.colorScheme.onErrorContainer, modifier = Modifier.size(18.dp))
            }
        }
    }
}

@Composable
private fun TermsAndPrivacy(onOpen: (String) -> Unit) {
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val link = MaterialTheme.colorScheme.primary
    val text: AnnotatedString = buildAnnotatedString {
        withStyle(SpanStyle(color = muted)) { append(stringResource(R.string.s_terms_prefix)) }
        pushStringAnnotation("TOS", AppConstant.YiglyTOSURL)
        withStyle(SpanStyle(color = link, fontWeight = FontWeight.Medium, textDecoration = TextDecoration.Underline)) {
            append(stringResource(R.string.s_terms))
        }
        pop()
        withStyle(SpanStyle(color = muted)) { append(stringResource(R.string.s_and)) }
        pushStringAnnotation("PP", AppConstant.YiglyPrivacyPolicy)
        withStyle(SpanStyle(color = link, fontWeight = FontWeight.Medium, textDecoration = TextDecoration.Underline)) {
            append(stringResource(R.string.s_privacy))
        }
        pop()
    }
    ClickableText(
        text = text,
        modifier = Modifier.fillMaxWidth(),
        style = MaterialTheme.typography.bodySmall.copy(textAlign = TextAlign.Center),
        onClick = { offset ->
            text.getStringAnnotations("TOS", offset, offset).firstOrNull()?.let { onOpen(it.item) }
            text.getStringAnnotations("PP", offset, offset).firstOrNull()?.let { onOpen(it.item) }
        }
    )
}

private fun handleSignIn(result: GetCredentialResponse, viewModel: LoginViewModel) {
    val credential = result.credential
    if (credential is CustomCredential && credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
        try {
            val googleCredential = GoogleIdTokenCredential.createFrom(credential.data)
            viewModel.signInWithGoogle(GoogleAuthProvider.getCredential(googleCredential.idToken, null))
        } catch (e: GoogleIdTokenParsingException) {
            viewModel.handleError("Invalid Google ID token")
        }
    } else {
        viewModel.handleError("Unexpected credential type")
    }
}
