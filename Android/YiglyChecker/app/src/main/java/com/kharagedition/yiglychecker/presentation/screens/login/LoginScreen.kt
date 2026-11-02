package com.kharagedition.yiglychecker.presentation.screens.login

import android.content.Context
import android.content.Intent
import android.provider.Settings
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
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.ClickableText
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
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
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import androidx.hilt.navigation.compose.hiltViewModel
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import com.google.firebase.auth.GoogleAuthProvider
import com.kharagedition.yiglychecker.data.analytics.Analytics
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.data.local.AppLanguage
import com.kharagedition.yiglychecker.presentation.assistant.YiglyMark
import com.kharagedition.yiglychecker.ui.theme.BwSmallShape
import com.kharagedition.yiglychecker.ui.theme.BwTheme
import com.kharagedition.yiglychecker.ui.theme.PrimaryButton
import com.kharagedition.yiglychecker.ui.theme.SecondaryButton
import com.kharagedition.yiglychecker.ui.theme.TibetanFontFamily
import com.kharagedition.yiglychecker.ui.theme.bw
import com.kharagedition.yiglychecker.utils.AppConstant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.security.MessageDigest
import java.util.UUID

/**
 * Sign in (docs/design/SIGN_IN.md). A small preview of the product (a Tibetan sentence with a
 * mistake and the pill that found it) sits above the headline; below it, Continue with Google, then
 * email and password. Create account, Forgot password and Check your inbox replace the form.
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

    BwTheme {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(bw.paper)
                .statusBarsPadding()
                .navigationBarsPadding()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 24.dp, vertical = 12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().height(44.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    YiglyMark(size = 34.dp)
                    Text(stringResource(R.string.app_name), style = MaterialTheme.typography.titleMedium, color = bw.ink)
                }
                LanguageToggle(current = currentLanguage, onChange = onLanguageChange)
            }

            when (state.mode) {
                AuthMode.SIGN_IN -> {
                    Box(
                        modifier = Modifier.fillMaxWidth().padding(top = 28.dp, bottom = 52.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        ProductPreview()
                    }
                    Heading(stringResource(R.string.s_login_title))
                    Text(
                        text = stringResource(R.string.s_login_subtitle),
                        style = MaterialTheme.typography.bodyLarge,
                        color = bw.ink2,
                        modifier = Modifier.padding(top = 8.dp, bottom = 24.dp)
                    )
                    SignInForm(
                        state = state,
                        viewModel = viewModel,
                        onGoogle = {
                            Analytics.track("sign_in_method_selected", mapOf("method" to "google"), "sign_in")
                            scope.launch { googleSignIn(context, credentialManager, viewModel) }
                        }
                    )
                }
                AuthMode.CREATE_ACCOUNT -> {
                    Spacer(Modifier.height(32.dp))
                    Heading(stringResource(R.string.s_create_account_title))
                    Spacer(Modifier.height(20.dp))
                    CreateAccountForm(state, viewModel)
                }
                AuthMode.FORGOT_PASSWORD, AuthMode.RESET_SENT -> {
                    Spacer(Modifier.height(32.dp))
                    Heading(stringResource(R.string.s_reset_title))
                    Spacer(Modifier.height(20.dp))
                    ForgotPasswordForm(state, viewModel)
                }
                AuthMode.CHECK_INBOX -> {
                    Spacer(Modifier.height(32.dp))
                    Heading(stringResource(R.string.s_inbox_title))
                    Spacer(Modifier.height(12.dp))
                    CheckInbox(state, viewModel)
                }
            }

            if (state.mode != AuthMode.CHECK_INBOX) {
                Spacer(Modifier.height(24.dp))
                TermsAndPrivacy(onOpen = uriHandler::openUri)
            }
        }
    }
}

@Composable
private fun Heading(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.headlineMedium.copy(fontFamily = FontFamily.Serif),
        color = bw.ink
    )
}

@Composable
private fun SignInForm(state: LoginState, viewModel: LoginViewModel, onGoogle: () -> Unit) {
    val focus = LocalFocusManager.current
    GoogleButton(loading = state.isLoading, onClick = onGoogle)
    OrDivider()
    EmailField(state.email, viewModel::onEmailChange, ImeAction.Next)
    Spacer(Modifier.height(12.dp))
    PasswordField(
        value = state.password,
        onChange = viewModel::onPasswordChange,
        visible = state.passwordVisible,
        onToggle = viewModel::togglePasswordVisible,
        onDone = { focus.clearFocus(); viewModel.signInWithEmail() }
    )
    Spacer(Modifier.height(16.dp))
    LoadingPrimary(stringResource(R.string.s_continue), state.isLoading) { focus.clearFocus(); viewModel.signInWithEmail() }
    Notice(state)
    Spacer(Modifier.height(12.dp))
    TextLink(stringResource(R.string.s_forgot_password)) { viewModel.setMode(AuthMode.FORGOT_PASSWORD) }
    Spacer(Modifier.height(12.dp))
    PromptLink(stringResource(R.string.s_new_here), stringResource(R.string.s_create_account_link)) {
        viewModel.setMode(AuthMode.CREATE_ACCOUNT)
    }
    // Sign in with Apple: nothing on screen while AppConstant.APPLE_SIGN_IN_ENABLED is false.
}

@Composable
private fun CreateAccountForm(state: LoginState, viewModel: LoginViewModel) {
    val focus = LocalFocusManager.current
    BwField(
        value = state.name,
        onChange = viewModel::onNameChange,
        label = stringResource(R.string.s_name),
        keyboard = KeyboardOptions(keyboardType = KeyboardType.Text, imeAction = ImeAction.Next)
    )
    Spacer(Modifier.height(12.dp))
    EmailField(state.email, viewModel::onEmailChange, ImeAction.Next)
    Spacer(Modifier.height(12.dp))
    PasswordField(
        value = state.password,
        onChange = viewModel::onPasswordChange,
        visible = state.passwordVisible,
        onToggle = viewModel::togglePasswordVisible,
        hint = stringResource(R.string.s_password_hint),
        onDone = { focus.clearFocus(); viewModel.createAccount() }
    )
    Spacer(Modifier.height(16.dp))
    LoadingPrimary(stringResource(R.string.s_create_account), state.isLoading) { focus.clearFocus(); viewModel.createAccount() }
    Notice(state)
    Spacer(Modifier.height(16.dp))
    PromptLink(stringResource(R.string.s_have_account), stringResource(R.string.s_sign_in)) {
        viewModel.setMode(AuthMode.SIGN_IN)
    }
}

@Composable
private fun ForgotPasswordForm(state: LoginState, viewModel: LoginViewModel) {
    val focus = LocalFocusManager.current
    if (state.mode == AuthMode.RESET_SENT) {
        Text(stringResource(R.string.s_reset_sent, state.sentTo), style = MaterialTheme.typography.bodyLarge, color = bw.ink)
    } else {
        Text(stringResource(R.string.s_reset_sub), style = MaterialTheme.typography.bodyMedium, color = bw.ink2)
        Spacer(Modifier.height(16.dp))
        EmailField(state.email, viewModel::onEmailChange, ImeAction.Done, onDone = { focus.clearFocus(); viewModel.sendPasswordReset() })
        Spacer(Modifier.height(16.dp))
        LoadingPrimary(stringResource(R.string.s_send_reset_link), state.isLoading) { focus.clearFocus(); viewModel.sendPasswordReset() }
        Notice(state)
    }
    Spacer(Modifier.height(16.dp))
    TextLink(stringResource(R.string.s_back_to_sign_in)) { viewModel.setMode(AuthMode.SIGN_IN) }
}

@Composable
private fun CheckInbox(state: LoginState, viewModel: LoginViewModel) {
    Text(stringResource(R.string.s_inbox_body, state.sentTo), style = MaterialTheme.typography.bodyLarge, color = bw.ink2)
    Spacer(Modifier.height(24.dp))
    LoadingPrimary(stringResource(R.string.s_inbox_verified), state.isLoading, viewModel::checkVerified)
    Spacer(Modifier.height(10.dp))
    SecondaryButton(
        text = if (state.resendSecondsLeft > 0) stringResource(R.string.s_inbox_resend_in, state.resendSecondsLeft)
        else stringResource(R.string.s_inbox_resend),
        onClick = viewModel::resendVerification,
        enabled = state.resendSecondsLeft == 0,
        modifier = Modifier.fillMaxWidth().height(50.dp)
    )
    Notice(state)
    Spacer(Modifier.height(20.dp))
    TextLink(stringResource(R.string.s_inbox_continue), centered = true, onClick = viewModel::continueWithoutVerifying)
    Spacer(Modifier.height(8.dp))
    TextLink(stringResource(R.string.s_inbox_other_email), centered = true, muted = true, onClick = viewModel::useDifferentEmail)
}

/** Secondary button (panel fill, line border, ink text) with the Google mark. */
@Composable
private fun GoogleButton(loading: Boolean, onClick: () -> Unit) {
    OutlinedButton(
        onClick = onClick,
        enabled = !loading,
        modifier = Modifier.fillMaxWidth().height(50.dp),
        shape = BwSmallShape,
        border = BorderStroke(1.dp, bw.line),
        colors = ButtonDefaults.outlinedButtonColors(
            containerColor = bw.panel,
            contentColor = bw.ink,
            disabledContainerColor = bw.panel,
            disabledContentColor = bw.ink3
        )
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Image(painterResource(R.drawable.ic_google), contentDescription = null, modifier = Modifier.size(20.dp))
            Text(stringResource(R.string.s_continue_google), fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = bw.ink)
        }
    }
}

@Composable
private fun OrDivider() {
    Row(Modifier.fillMaxWidth().padding(vertical = 20.dp), verticalAlignment = Alignment.CenterVertically) {
        HorizontalDivider(Modifier.weight(1f), color = bw.line)
        Text(
            stringResource(R.string.s_or),
            style = MaterialTheme.typography.bodySmall,
            color = bw.ink3,
            modifier = Modifier.padding(horizontal = 12.dp)
        )
        HorizontalDivider(Modifier.weight(1f), color = bw.line)
    }
}

/** Primary button that shows a spinner while [loading]. */
@Composable
private fun LoadingPrimary(text: String, loading: Boolean, onClick: () -> Unit) {
    Box(contentAlignment = Alignment.Center) {
        PrimaryButton(
            text = if (loading) "" else text,
            onClick = onClick,
            enabled = !loading,
            modifier = Modifier.fillMaxWidth().height(50.dp)
        )
        if (loading) CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp, color = bw.ink)
    }
}

@Composable
private fun EmailField(value: String, onChange: (String) -> Unit, ime: ImeAction, onDone: () -> Unit = {}) {
    BwField(
        value = value,
        onChange = onChange,
        label = stringResource(R.string.s_email),
        keyboard = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ime, autoCorrect = false),
        onDone = onDone
    )
}

@Composable
private fun PasswordField(
    value: String,
    onChange: (String) -> Unit,
    visible: Boolean,
    onToggle: () -> Unit,
    hint: String? = null,
    onDone: () -> Unit
) {
    BwField(
        value = value,
        onChange = onChange,
        label = stringResource(R.string.s_password),
        keyboard = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done, autoCorrect = false),
        onDone = onDone,
        hint = hint,
        visualTransformation = if (visible) VisualTransformation.None else PasswordVisualTransformation(),
        trailing = {
            Text(
                stringResource(if (visible) R.string.s_hide else R.string.s_show),
                style = MaterialTheme.typography.labelLarge,
                color = bw.ink,
                modifier = Modifier
                    .clip(BwSmallShape)
                    .clickable(onClick = onToggle)
                    .padding(horizontal = 12.dp, vertical = 8.dp)
            )
        }
    )
}

@Composable
private fun BwField(
    value: String,
    onChange: (String) -> Unit,
    label: String,
    keyboard: KeyboardOptions,
    onDone: () -> Unit = {},
    hint: String? = null,
    visualTransformation: VisualTransformation = VisualTransformation.None,
    trailing: (@Composable () -> Unit)? = null
) {
    val focus = LocalFocusManager.current
    Column {
        Text(label, style = MaterialTheme.typography.labelLarge, color = bw.ink2, modifier = Modifier.padding(bottom = 6.dp))
        OutlinedTextField(
            value = value,
            onValueChange = onChange,
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            textStyle = MaterialTheme.typography.bodyLarge.copy(color = bw.ink),
            shape = BwSmallShape,
            keyboardOptions = keyboard,
            keyboardActions = KeyboardActions(
                onNext = { focus.moveFocus(FocusDirection.Down) },
                onDone = { onDone() }
            ),
            visualTransformation = visualTransformation,
            trailingIcon = trailing,
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = bw.ink,
                unfocusedBorderColor = bw.line,
                focusedContainerColor = bw.panel,
                unfocusedContainerColor = bw.panel,
                cursorColor = bw.ink,
                focusedTextColor = bw.ink,
                unfocusedTextColor = bw.ink
            )
        )
        hint?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = bw.ink3, modifier = Modifier.padding(top = 6.dp))
        }
    }
}

/** One line under the form: ink text with a 1 dp ink rule on the left. Errors and notes alike. */
@Composable
private fun Notice(state: LoginState) {
    val text = state.error?.let { stringResource(it.messageRes) }
        ?: when (state.info) {
            AuthInfo.VERIFICATION_RESENT -> stringResource(R.string.s_inbox_resent)
            AuthInfo.NOT_VERIFIED_YET -> stringResource(R.string.s_inbox_not_yet)
            null -> null
        }
        ?: return
    Row(Modifier.fillMaxWidth().padding(top = 14.dp).height(IntrinsicSize.Min)) {
        Box(Modifier.width(1.dp).fillMaxHeight().background(bw.ink))
        Text(
            text,
            style = MaterialTheme.typography.bodyMedium,
            color = bw.ink,
            modifier = Modifier.padding(start = 10.dp, top = 2.dp, bottom = 2.dp)
        )
    }
}

@Composable
private fun TextLink(text: String, centered: Boolean = false, muted: Boolean = false, onClick: () -> Unit) {
    Box(Modifier.fillMaxWidth(), contentAlignment = if (centered) Alignment.Center else Alignment.CenterStart) {
        Text(
            text,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.Medium,
            color = if (muted) bw.ink2 else bw.ink,
            textDecoration = TextDecoration.Underline,
            modifier = Modifier.heightIn(min = 32.dp).clickable(onClick = onClick).padding(vertical = 6.dp)
        )
    }
}

/** "New here? Create an account", centered. */
@Composable
private fun PromptLink(prompt: String, link: String, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
        Text(prompt, style = MaterialTheme.typography.bodyMedium, color = bw.ink2)
        Text(
            link,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.SemiBold,
            color = bw.ink,
            textDecoration = TextDecoration.Underline,
            modifier = Modifier.clickable(onClick = onClick).padding(vertical = 6.dp)
        )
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
private fun TermsAndPrivacy(onOpen: (String) -> Unit) {
    val muted = bw.ink3
    val link = bw.ink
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

private fun hashedNonce(): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(UUID.randomUUID().toString().toByteArray())
    return digest.joinToString("") { "%02x".format(it) }
}

/**
 * Google through Credential Manager. When the phone has no usable Google account ("No credentials
 * available"), falls back to the Sign in with Google flow, which lets the user add or choose an
 * account. If that also finds nothing, opens the system "add Google account" screen and says so.
 */
private suspend fun googleSignIn(context: Context, credentialManager: CredentialManager, viewModel: LoginViewModel) {
    viewModel.startLoading()
    val clientId = context.getString(R.string.default_web_client_id)
    try {
        val result = try {
            val option = GetGoogleIdOption.Builder()
                .setFilterByAuthorizedAccounts(false)
                .setServerClientId(clientId)
                .setNonce(hashedNonce())
                .build()
            credentialManager.getCredential(context, GetCredentialRequest.Builder().addCredentialOption(option).build())
        } catch (e: NoCredentialException) {
            val option = GetSignInWithGoogleOption.Builder(clientId).setNonce(hashedNonce()).build()
            credentialManager.getCredential(context, GetCredentialRequest.Builder().addCredentialOption(option).build())
        }
        handleSignIn(result, viewModel)
    } catch (e: GetCredentialCancellationException) {
        viewModel.cancelLoading()
    } catch (e: NoCredentialException) {
        viewModel.showError(AuthError.GOOGLE_NO_ACCOUNT)
        openAddGoogleAccount(context)
    } catch (e: CancellationException) {
        throw e
    } catch (e: GetCredentialException) {
        viewModel.showError(AuthError.UNKNOWN)
    } catch (e: Exception) {
        viewModel.showError(AuthError.UNKNOWN)
    }
}

private fun openAddGoogleAccount(context: Context) {
    val intent = Intent(Settings.ACTION_ADD_ACCOUNT)
        .putExtra(Settings.EXTRA_ACCOUNT_TYPES, arrayOf("com.google"))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    runCatching { context.startActivity(intent) }
}

private fun handleSignIn(result: GetCredentialResponse, viewModel: LoginViewModel) {
    val credential = result.credential
    if (credential is CustomCredential && credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
        try {
            val googleCredential = GoogleIdTokenCredential.createFrom(credential.data)
            viewModel.signInWithGoogle(GoogleAuthProvider.getCredential(googleCredential.idToken, null))
        } catch (e: GoogleIdTokenParsingException) {
            viewModel.showError(AuthError.UNKNOWN)
        }
    } else {
        viewModel.showError(AuthError.UNKNOWN)
    }
}
