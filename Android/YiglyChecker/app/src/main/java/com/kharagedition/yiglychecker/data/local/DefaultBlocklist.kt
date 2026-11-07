package com.kharagedition.yiglychecker.data.local

/**
 * Apps the floating assistant stays off in until the user unblocks them: password managers,
 * authenticator apps, banking and payment apps, and the system screens where PINs, passwords and
 * credentials are typed. Android hands an accessibility service the text of these apps like any
 * other (FLAG_SECURE stops screenshots, not accessibility), so they are excluded up front instead of
 * waiting for the user to drop the pill on the X in each one.
 *
 * A package missing here is still covered by the password-field rule; one listed that is not
 * installed costs nothing. Keep the list to apps where typed text is credentials or money.
 */
object DefaultBlocklist {

    private val passwordManagers = setOf(
        "com.x8bit.bitwarden",
        "com.onepassword.android",
        "com.agilebits.onepassword",
        "com.lastpass.lpandroid",
        "com.dashlane",
        "com.callpod.android_apps.keeper",
        "keepass2android.keepass2android",
        "keepass2android.keepass2android_nonet",
        "com.kunzisoft.keepass.free",
        "com.kunzisoft.keepass.libre",
        "com.kunzisoft.keepass.pro",
        "proton.android.pass",
        "io.enpass.app",
        "com.nordpass.android.app.password.manager",
        "com.mseven.msecure",
        "com.siber.roboform"
    )

    private val authenticators = setOf(
        "com.google.android.apps.authenticator2",
        "com.azure.authenticator",
        "com.authy.authy",
        "com.duosecurity.duomobile",
        "com.beemdevelopment.aegis",
        "org.fedorahosted.freeotp",
        "org.liberty.android.freeotpplus",
        "com.yubico.yubioath",
        "me.jmh.authenticatorpro",
        "com.okta.android.auth"
    )

    /** Banking, payment and wallet apps, weighted to where Yigly's users are (India, Nepal, US, Europe). */
    private val banking = setOf(
        // India: UPI and banks
        "com.google.android.apps.nbu.paisa.user",
        "com.phonepe.app",
        "net.one97.paytm",
        "in.org.npci.upiapp",
        "com.sbi.lotusintouch",
        "com.sbi.SBIFreedomPlus",
        "com.sbi.upi",
        "com.snapwork.hdfc",
        "com.csam.icici.bank.imobile",
        "com.axis.mobile",
        "com.msf.kbank.mobile",
        "com.bankofbaroda.mconnect",
        // Nepal
        "com.f1soft.esewa",
        "com.khalti",
        // US
        "com.chase.sig.android",
        "com.wf.wellsfargomobile",
        "com.infonow.bofa",
        "com.citi.citimobile",
        "com.usaa.mobile.android.usaa",
        "com.konylabs.capitalone",
        "com.americanexpress.android.acctsvcs.us",
        "com.discoverfinancial.mobile",
        "com.paypal.android.p2pmobile",
        "com.venmo",
        "com.squareup.cash",
        "com.zellepay.zelle",
        // Europe and international
        "com.revolut.revolut",
        "com.transferwise.android",
        "co.uk.getmondo",
        "com.starlingbank.android",
        "com.barclays.android.barclaysmobilebanking",
        "uk.co.hsbc.hsbcukmobilebanking",
        "com.grppl.android.shell.CMBlloydsTSB73",
        "de.number26.android",
        // Crypto wallets and exchanges
        "com.coinbase.android",
        "com.binance.dev",
        "io.metamask",
        "com.wallet.crypto.trustapp"
    )

    /** System screens for PINs, passwords, passkeys and saved credentials. */
    private val system = setOf(
        "com.android.settings",
        "com.android.systemui",
        "com.android.keychain",
        "com.android.credentialmanager",
        "com.google.android.gms",
        "com.samsung.android.samsungpass"
    )

    val packages: Set<String> = passwordManagers + authenticators + banking + system
}
