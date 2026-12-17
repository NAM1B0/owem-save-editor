#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#import "OWCodeLines.h"

@class OWWorkspace, OWCodeSheet;
typedef void (^OWResult)(id value, NSString *error);

@interface OWPane : UIViewController
@property(nonatomic, strong) OWWorkspace *workspace;
@property(nonatomic, copy) NSString *section;
@property(nonatomic) BOOL editingNumber;
- (void)updateBar;
@end

@interface OWWorkspace : NSObject <WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler>
@property(nonatomic, strong) WKWebView *web;
@property(nonatomic, weak) OWPane *pane;
@property(nonatomic, strong) NSURL *entry;
@property(nonatomic, strong) NSURL *storeURL;
@property(nonatomic, strong) NSDictionary *record;
@property(nonatomic, strong) dispatch_queue_t storage;
@property(nonatomic) BOOL ready, busy, hasSave;
- (void)activate:(OWPane *)pane;
- (void)finish;
- (void)showImporter;
- (void)showExporter;
- (void)showOriginal;
- (void)showExportSheet:(BOOL)original;
- (void)loadCode:(NSString *)code from:(OWCodeSheet *)sheet;
- (void)shareCode:(NSString *)code format:(NSString *)format info:(NSDictionary *)info from:(OWCodeSheet *)sheet;
@end

// WKUserContentController retains handlers. A weak forwarding object keeps ownership in the scene.
@interface OWMessages : NSObject <WKScriptMessageHandler>
@property(nonatomic, weak) OWWorkspace *owner;
@end
@implementation OWMessages
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    [self.owner userContentController:controller didReceiveScriptMessage:message];
}
@end

static void OWAlert(UIViewController *vc, NSString *title, NSString *message) {
    if (!vc || !vc.view.window) return;
    UIAlertController *alert = [UIAlertController alertControllerWithTitle:title message:message
                                                          preferredStyle:UIAlertControllerStyleAlert];
    [alert addAction:[UIAlertAction actionWithTitle:@"好" style:UIAlertActionStyleDefault handler:nil]];
    [vc presentViewController:alert animated:YES completion:nil];
}

static NSString *OWTextFromData(NSData *data) {
    if (!data.length) return nil;
    const uint8_t *p = data.bytes;
    NSStringEncoding enc = NSUTF8StringEncoding;
    if (data.length >= 2) {
        if ((p[0] == 0xff && p[1] == 0xfe) || (p[0] == 0xfe && p[1] == 0xff)) enc = NSUnicodeStringEncoding;
        else if (p[1] == 0 && p[0] != 0) enc = NSUTF16LittleEndianStringEncoding;
        else if (p[0] == 0 && p[1] != 0) enc = NSUTF16BigEndianStringEncoding;
    }
    NSString *text = [[NSString alloc] initWithData:data encoding:enc];
    if ([text hasPrefix:@"\uFEFF"]) text = [text substringFromIndex:1];
    return text;
}

static NSString *OWDisplayCode(NSString *code, NSUInteger *caret) {
    NSUInteger count = code.length;
    if (count <= OWCodeParagraphLength) return code;
    NSMutableData *src = [NSMutableData dataWithLength:count * sizeof(unichar)];
    [code getCharacters:src.mutableBytes range:NSMakeRange(0, count)];
    NSMutableData *out = [NSMutableData dataWithLength:(count + count / OWCodeParagraphLength) * sizeof(unichar)];
    size_t displayCaret = 0;
    size_t length = OWBreakCodeLines(src.bytes, count, out.mutableBytes, caret ? *caret : 0, &displayCaret);
    if (caret) *caret = displayCaret;
    if (length == count) return code;
    return [[NSString alloc] initWithCharacters:out.bytes length:length];
}

static NSString *OWContinuousCode(NSString *display) {
    return [[display componentsSeparatedByCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet]
            componentsJoinedByString:@""];
}

@interface OWCodeTextView : UITextView
@end
@implementation OWCodeTextView
- (void)copy:(id)sender {
    if (self.selectedRange.length)
        UIPasteboard.generalPasteboard.string = OWContinuousCode([self.text substringWithRange:self.selectedRange]);
}
- (void)cut:(id)sender {
    if (self.isEditable && self.selectedRange.length) {
        NSString *selected = OWContinuousCode([self.text substringWithRange:self.selectedRange]);
        [super cut:sender];
        UIPasteboard.generalPasteboard.string = selected;
    }
}
@end

@interface OWCodeSheet : UIViewController <UIDocumentPickerDelegate, UITextViewDelegate>
@property(nonatomic, weak) OWWorkspace *workspace;
@property(nonatomic, copy) NSString *code;
@property(nonatomic, strong) NSDictionary *info;
@property(nonatomic, strong) UITextView *input;
@property(nonatomic, strong) UILabel *status;
@property(nonatomic, strong) UIButton *shareButton;
@property(nonatomic) BOOL exporting, working;
@property(nonatomic) BOOL replacingDisplayText;
@property(nonatomic) BOOL didShowExport;
- (void)setWorking:(BOOL)working;
@end

@implementation OWCodeSheet
- (UIButton *)button:(NSString *)title symbol:(NSString *)symbol action:(SEL)action {
    UIButtonConfiguration *conf = [UIButtonConfiguration tintedButtonConfiguration];
    conf.title = title;
    conf.image = [UIImage systemImageNamed:symbol];
    conf.imagePadding = 6;
    conf.cornerStyle = UIButtonConfigurationCornerStyleMedium;
    UIButton *b = [UIButton buttonWithConfiguration:conf primaryAction:nil];
    b.titleLabel.adjustsFontForContentSizeCategory = YES;
    b.titleLabel.numberOfLines = 2;
    if (action) [b addTarget:self action:action forControlEvents:UIControlEventTouchUpInside];
    [b.heightAnchor constraintGreaterThanOrEqualToConstant:44].active = YES;
    return b;
}
- (void)viewDidLoad {
    [super viewDidLoad];
    self.title = self.exporting ? ([self.info[@"original"] boolValue] ? @"另存导入的原码" : @"导出存档") : @"导入存档";
    self.view.backgroundColor = UIColor.systemGroupedBackgroundColor;
    self.navigationItem.leftBarButtonItem = [[UIBarButtonItem alloc]
        initWithBarButtonSystemItem:self.exporting ? UIBarButtonSystemItemDone : UIBarButtonSystemItemCancel
        target:self action:@selector(closeSheet)];
    if (!self.exporting) {
        self.navigationItem.rightBarButtonItem = [[UIBarButtonItem alloc] initWithTitle:@"导入"
            style:UIBarButtonItemStyleDone target:self action:@selector(importText)];
    }

    self.input = [OWCodeTextView new];
    self.input.delegate = self;
    self.input.allowsEditingTextAttributes = NO;
    self.input.font = [[UIFontMetrics metricsForTextStyle:UIFontTextStyleBody]
        scaledFontForFont:[UIFont monospacedSystemFontOfSize:15 weight:UIFontWeightRegular]];
    self.input.adjustsFontForContentSizeCategory = YES;
    self.input.textContainerInset = UIEdgeInsetsMake(10, 9, 10, 9);
    self.input.textContainer.lineBreakMode = NSLineBreakByCharWrapping;
    self.input.backgroundColor = UIColor.secondarySystemGroupedBackgroundColor;
    self.input.layer.cornerRadius = 10;
    self.input.textColor = UIColor.labelColor;
    self.input.autocorrectionType = UITextAutocorrectionTypeNo;
    self.input.spellCheckingType = UITextSpellCheckingTypeNo;
    self.input.smartQuotesType = UITextSmartQuotesTypeNo;
    self.input.smartDashesType = UITextSmartDashesTypeNo;
    self.input.autocapitalizationType = UITextAutocapitalizationTypeNone;
    self.input.editable = !self.exporting;
    self.input.selectable = YES;
    self.input.accessibilityLabel = @"存档码";

    self.status = [UILabel new];
    self.status.font = [UIFont preferredFontForTextStyle:UIFontTextStyleFootnote];
    self.status.adjustsFontForContentSizeCategory = YES;
    self.status.textColor = UIColor.secondaryLabelColor;
    self.status.numberOfLines = 2;
    self.status.text = self.exporting
        ? [NSString stringWithFormat:@"%@ · 第 %@ 周 · %lu 字符",self.info[@"club"],self.info[@"week"],(unsigned long)self.code.length]
        : @"粘贴 10 位游戏云码、OWEM1. 长码，或选取 TXT 文件。";

    UIStackView *actions = [UIStackView new];
    actions.axis = UILayoutConstraintAxisHorizontal;
    actions.spacing = 8;
    actions.distribution = self.exporting ? UIStackViewDistributionFillProportionally : UIStackViewDistributionFillEqually;
    if (self.exporting) {
        [actions addArrangedSubview:[self button:@"全选复制" symbol:@"doc.on.doc" action:@selector(copyCode)]];
        self.shareButton = [self button:@"分享文件" symbol:@"square.and.arrow.up" action:NULL];
        NSMutableArray<UIMenuElement *> *formats = [NSMutableArray array];
        __weak OWCodeSheet *weakSheet = self;
        for (NSString *ext in @[@"txt", @"docx"]) {
            NSString *title = [ext isEqualToString:@"txt"] ? @"文本文件（TXT）" : @"Word 文档（DOCX）";
            [formats addObject:[UIAction actionWithTitle:title image:nil identifier:nil handler:^(UIAction *a) {
                OWCodeSheet *sheet = weakSheet;
                [sheet.workspace shareCode:sheet.code format:ext info:sheet.info from:sheet];
            }]];
        }
        self.shareButton.menu = [UIMenu menuWithTitle:@"分享存档文件" children:formats];
        self.shareButton.showsMenuAsPrimaryAction = YES;
        [actions addArrangedSubview:self.shareButton];
    } else {
        [actions addArrangedSubview:[self button:@"粘贴" symbol:@"doc.on.clipboard" action:@selector(pasteCode)]];
        [actions addArrangedSubview:[self button:@"选取 TXT" symbol:@"folder" action:@selector(pickFile)]];
    }

    UILabel *privacyNote = [UILabel new];
    privacyNote.font = [UIFont preferredFontForTextStyle:UIFontTextStyleFootnote];
    privacyNote.adjustsFontForContentSizeCategory = YES;
    privacyNote.textColor = UIColor.secondaryLabelColor;
    privacyNote.numberOfLines = 0;
    privacyNote.text = @"本编辑器可完全离线使用。如果 iOS 弹出「允许使用 WLAN 与行动数据」的提示，请直接选择「不允许」。存档码的导入、修改、复制和文件导出均在本机完成，编辑器不会上传你的存档。";

    UIStackView *stack = [[UIStackView alloc] initWithArrangedSubviews:@[self.status,actions,self.input,privacyNote]];
    if (self.exporting) {
        UILabel *copyHint = [UILabel new];
        copyHint.font = [UIFont preferredFontForTextStyle:UIFontTextStyleFootnote];
        copyHint.adjustsFontForContentSizeCategory = YES;
        copyHint.textColor = UIColor.secondaryLabelColor;
        copyHint.numberOfLines = 0;
        copyHint.text = @"请直接点击“全选复制”到剪贴板，不要手动拷贝。";
        [stack insertArrangedSubview:copyHint atIndex:2];
    }
    stack.axis = UILayoutConstraintAxisVertical;
    stack.spacing = 10; stack.translatesAutoresizingMaskIntoConstraints = NO;
    [self.input setContentHuggingPriority:UILayoutPriorityDefaultLow forAxis:UILayoutConstraintAxisVertical];
    [self.input setContentCompressionResistancePriority:UILayoutPriorityDefaultLow forAxis:UILayoutConstraintAxisVertical];
    [self.view addSubview:stack];
    UILayoutGuide *safe = self.view.safeAreaLayoutGuide;
    [NSLayoutConstraint activateConstraints:@[
        [stack.leadingAnchor constraintEqualToAnchor:safe.leadingAnchor constant:14],
        [stack.trailingAnchor constraintEqualToAnchor:safe.trailingAnchor constant:-14],
        [stack.topAnchor constraintEqualToAnchor:safe.topAnchor constant:10],
        [stack.bottomAnchor constraintEqualToAnchor:self.view.keyboardLayoutGuide.topAnchor constant:-10]
    ]];
}
- (void)viewDidLayoutSubviews {
    [super viewDidLayoutSubviews];
    if (self.exporting && !self.didShowExport && CGRectGetWidth(self.input.bounds) > 0) {
        self.didShowExport = YES;
        self.input.text = OWDisplayCode(self.code, NULL);
        self.input.selectedRange = NSMakeRange(0, 0);
        [self.input setContentOffset:CGPointZero animated:NO];
    }
}
- (void)setWorking:(BOOL)working {
    _working = working;
    self.navigationItem.rightBarButtonItem.enabled = !working;
    self.navigationItem.leftBarButtonItem.enabled = !working;
    self.navigationController.modalInPresentation = working;
    self.view.userInteractionEnabled = !working;
}
- (void)closeSheet { [self dismissViewControllerAnimated:YES completion:nil]; }
- (BOOL)textView:(UITextView *)view shouldChangeTextInRange:(NSRange)range replacementText:(NSString *)replacement {
    if (self.replacingDisplayText || view.markedTextRange) return YES;
    NSString *current = view.text;
    NSUInteger after = NSMaxRange(range);
    NSRange priorBreak = [current rangeOfString:@"\n" options:NSBackwardsSearch range:NSMakeRange(0, range.location)];
    NSRange nextBreak = [current rangeOfString:@"\n" options:0 range:NSMakeRange(after, current.length - after)];
    NSUInteger start = priorBreak.location == NSNotFound ? 0 : NSMaxRange(priorBreak);
    NSUInteger end = nextBreak.location == NSNotFound ? current.length : nextBreak.location;
    if (end - start - range.length + replacement.length <= OWCodeParagraphLength) return YES;

    NSString *before = [current substringWithRange:NSMakeRange(start, range.location - start)];
    NSString *tail = [current substringWithRange:NSMakeRange(after, end - after)];
    NSString *edited = [[before stringByAppendingString:replacement] stringByAppendingString:tail];
    NSUInteger caret = before.length + replacement.length;
    NSString *display = OWDisplayCode(edited, &caret);
    if (display == edited) return YES;
    UITextPosition *origin = view.beginningOfDocument;
    UITextRange *paragraphs = [view textRangeFromPosition:[view positionFromPosition:origin offset:start]
                                              toPosition:[view positionFromPosition:origin offset:end]];
    if (!paragraphs) return YES;
    BOOL backspacing = (view.selectedRange.length == 0 && view.selectedRange.location == after);
    self.replacingDisplayText = YES;
    [view replaceRange:paragraphs withText:display];
    self.replacingDisplayText = NO;
    if (backspacing && !replacement.length && range.length == 1 && [current characterAtIndex:range.location] == '\n' &&
        caret && [display characterAtIndex:caret - 1] == '\n') --caret;
    view.selectedRange = NSMakeRange(start + caret, 0);
    return NO;
}
- (void)textViewDidChange:(UITextView *)view {
    // Some input methods commit text directly. Reflow these edits after composition ends.
    if (self.replacingDisplayText || view.markedTextRange) return;
    NSString *text = view.text;
    NSRange selection = view.selectedRange;
    if (selection.location == NSNotFound || NSMaxRange(selection) > text.length) return;
    NSUInteger start = selection.location;
    NSString *display = OWDisplayCode(text, &start);
    if (display == text) return;
    NSUInteger end = start;
    if (selection.length) {
        end = NSMaxRange(selection);
        OWDisplayCode(text, &end);
    }
    self.replacingDisplayText = YES;
    view.text = display;
    view.selectedRange = NSMakeRange(start, end - start);
    self.replacingDisplayText = NO;
}
- (void)pasteCode {
    NSString *text = UIPasteboard.generalPasteboard.string;
    if (!text.length) {
        self.status.text = @"未读到文本，请先复制存档码，或长按输入框粘贴。";
        return;
    }
    NSString *current = self.input.text ?: @"";
    NSRange range = self.input.selectedRange;
    if (range.location > current.length || range.length > current.length - range.location)
        range = NSMakeRange(current.length, 0);
    NSString *result = [current stringByReplacingCharactersInRange:range withString:text];
    NSUInteger caret = range.location + text.length;
    self.input.text = OWDisplayCode(result, &caret);
    self.input.selectedRange = NSMakeRange(caret, 0);
    self.status.text = @"已粘贴，点右上角「导入」。";
}
- (void)importText {
    if (self.working) return;
    if (!self.input.text.length) { self.status.text = @"请先粘贴存档码或选择 TXT。"; return; }
    [self.input resignFirstResponder];
    [self.workspace loadCode:OWContinuousCode(self.input.text) from:self];
}
- (void)copyCode {
    self.input.selectedRange = NSMakeRange(0, self.input.text.length);
    [UIPasteboard generalPasteboard].string = self.code;
    self.status.text = @"完整存档码已复制。";
    UIAccessibilityPostNotification(UIAccessibilityAnnouncementNotification,self.status.text);
}
- (void)pickFile {
    [self.input resignFirstResponder];
    UIDocumentPickerViewController *picker = [[UIDocumentPickerViewController alloc]
        initForOpeningContentTypes:@[UTTypePlainText] asCopy:YES];
    picker.delegate = self; picker.allowsMultipleSelection = NO;
    [self presentViewController:picker animated:YES completion:nil];
}
- (void)documentPicker:(UIDocumentPickerViewController *)controller didPickDocumentsAtURLs:(NSArray<NSURL *> *)urls {
    NSURL *file = urls.firstObject; if (!file) return;
    [self setWorking:YES];
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0), ^{
        BOOL scoped = [file startAccessingSecurityScopedResource];
        NSError *error = nil;
        NSData *bytes = [NSData dataWithContentsOfURL:file options:NSDataReadingMappedIfSafe error:&error];
        NSString *text = OWTextFromData(bytes);
        if (scoped) [file stopAccessingSecurityScopedResource];
        dispatch_async(dispatch_get_main_queue(), ^{
            [self setWorking:NO];
            if (!text.length) { self.status.text = error.localizedDescription ?: @"文件为空或文本编码无法识别。"; return; }
            self.input.text = OWDisplayCode(text, NULL);
            [self.input setSelectedRange:NSMakeRange(0,0)];
            [self.input setContentOffset:CGPointZero animated:NO];
            self.status.text = [NSString stringWithFormat:@"已选取 %@，点右上角「导入」。",file.lastPathComponent];
        });
    });
}
@end

@implementation OWWorkspace
- (instancetype)init {
    if ((self = [super init])) {
        self.storage = dispatch_queue_create("io.github.nam1b0.owem.session",DISPATCH_QUEUE_SERIAL);
        NSURL *dir = [[NSFileManager defaultManager] URLsForDirectory:NSApplicationSupportDirectory inDomains:NSUserDomainMask].firstObject;
        dir = [dir URLByAppendingPathComponent:@"Editor" isDirectory:YES];
        [[NSFileManager defaultManager] createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:nil];
        [dir setResourceValue:@YES forKey:NSURLIsExcludedFromBackupKey error:nil];
        self.storeURL = [dir URLByAppendingPathComponent:@"session.json"];
        NSData *saved = [NSData dataWithContentsOfURL:self.storeURL];
        if (saved) {
            id json = [NSJSONSerialization JSONObjectWithData:saved options:0 error:nil];
            if ([json isKindOfClass:NSDictionary.class] && [json[@"code"] isKindOfClass:NSString.class] &&
                [json[@"token"] isKindOfClass:NSString.class]) self.record = json;
        }
        WKWebViewConfiguration *configuration = [WKWebViewConfiguration new];
        configuration.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
        OWMessages *messages = [OWMessages new]; messages.owner = self;
        [configuration.userContentController addScriptMessageHandler:messages name:@"editor"];
        self.web = [[WKWebView alloc] initWithFrame:CGRectZero configuration:configuration];
        self.web.navigationDelegate = self;
        self.web.UIDelegate = self;
        self.web.opaque = NO; self.web.backgroundColor = UIColor.systemGroupedBackgroundColor;
        self.web.scrollView.backgroundColor = self.web.backgroundColor;
        self.web.scrollView.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
        self.web.scrollView.keyboardDismissMode = UIScrollViewKeyboardDismissModeInteractive;
        self.web.allowsLinkPreview = NO;
        self.entry = [NSBundle.mainBundle URLForResource:@"editor" withExtension:@"html" subdirectory:@"Web"];
        [self.web loadFileURL:self.entry allowingReadAccessToURL:self.entry.URLByDeletingLastPathComponent];
        [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(typeChanged:)
            name:UIContentSizeCategoryDidChangeNotification object:nil];
    }
    return self;
}
- (void)dealloc { [NSNotificationCenter.defaultCenter removeObserver:self]; }
- (void)writeRecord {
    NSDictionary *record = self.record; NSURL *url = self.storeURL;
    if (!record) return;
    dispatch_async(self.storage, ^{
        NSError *error = nil;
        NSData *data = [NSJSONSerialization dataWithJSONObject:record options:NSJSONWritingWithoutEscapingSlashes error:&error];
        BOOL ok = data && [data writeToURL:url options:NSDataWritingAtomic|NSDataWritingFileProtectionCompleteUntilFirstUserAuthentication error:&error];
        if (!ok) dispatch_async(dispatch_get_main_queue(), ^{
            if (!self.pane.presentedViewController) OWAlert(self.pane,@"进度暂存失败",error.localizedDescription ?: @"请导出存档码以保存修改。");
        });
    });
}
- (void)call:(NSString *)expression args:(NSDictionary *)args done:(OWResult)done {
    NSString *js = [NSString stringWithFormat:@"try {return {ok:true,value:(%@) ?? null};} catch(e) {return {ok:false,error:String(e.message||e)};}",expression];
    [self.web callAsyncJavaScript:js arguments:args ?: @{} inFrame:nil inContentWorld:WKContentWorld.pageWorld
        completionHandler:^(id result,NSError *error) {
            if (!done) return;
            if (error) { done(nil,error.localizedDescription);return; }
            if (![result isKindOfClass:NSDictionary.class] || ![result[@"ok"] boolValue]) {
                done(nil,[result isKindOfClass:NSDictionary.class] ? result[@"error"] : @"编辑器返回了无效结果。");
                return;
            }
            done(result[@"value"],nil);
        }];
}
- (void)typeChanged:(NSNotification *)note {
    CGFloat size = [UIFont preferredFontForTextStyle:UIFontTextStyleBody].pointSize;
    [self call:@"OWMobile.setSize(size)" args:@{@"size":@(size)} done:nil];
}
- (void)activate:(OWPane *)pane {
    if (self.pane == pane && self.web.superview == pane.view) { [pane updateBar]; return; }
    self.pane = pane; pane.editingNumber = NO;
    [self.web removeFromSuperview]; self.web.translatesAutoresizingMaskIntoConstraints = NO;
    [pane.view addSubview:self.web];
    UILayoutGuide *safe = pane.view.safeAreaLayoutGuide;
    [NSLayoutConstraint activateConstraints:@[
        [self.web.leadingAnchor constraintEqualToAnchor:safe.leadingAnchor],
        [self.web.trailingAnchor constraintEqualToAnchor:safe.trailingAnchor],
        [self.web.topAnchor constraintEqualToAnchor:safe.topAnchor],
        [self.web.bottomAnchor constraintEqualToAnchor:safe.bottomAnchor]
    ]];
    if (self.ready) [self call:@"OWMobile.changePage(page)" args:@{@"page":pane.section} done:nil];
    [pane updateBar];
}
- (void)finish {
    [self.web endEditing:YES];
    if (self.ready) [self call:@"OWMobile.finishInput()" args:nil done:nil];
    self.pane.editingNumber = NO; [self.pane updateBar];
}
- (void)setBusyState:(BOOL)b { self.busy=b; [self.pane updateBar]; }
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)m {
    if (m.webView != self.web || !m.frameInfo.isMainFrame || ![m.body isKindOfClass:NSDictionary.class]) return;
    NSDictionary *body = m.body; NSString *kind = body[@"kind"];
    if ([kind isEqual:@"ready"]) {
        NSString *page = self.pane.section ?: @"basic";
        [self typeChanged:nil];
        NSDictionary *r=self.record;
        if (r) {
            [self call:@"OWMobile.load(code,token,draft,page)" args:@{@"code":r[@"code"],@"token":r[@"token"],
                @"draft":r[@"draft"] ?: NSNull.null,@"page":page} done:^(id v,NSString *err) {
                self.ready=YES; self.hasSave=(err==nil); [self.pane updateBar];
                if (err) OWAlert(self.pane,@"无法恢复上次编辑",err);
                else [self call:@"OWMobile.changePage(page)" args:@{@"page":self.pane.section ?: @"basic"} done:nil];
            }];
        } else {
            self.ready=YES; [self.pane updateBar]; [self call:@"OWMobile.changePage(page)" args:@{@"page":page} done:nil];
        }
    } else if ([kind isEqual:@"generated"] && [body[@"token"] isKindOfClass:NSString.class] &&
               [body[@"code"] isKindOfClass:NSString.class] && [body[@"code"] hasPrefix:@"OWEM1."]) {
        self.record=@{@"code":body[@"code"],@"token":body[@"token"]};
        [self writeRecord]; self.hasSave=YES; [self.pane updateBar];
    } else if ([kind isEqual:@"import"]) {
        [self showImporter];
    } else if ([kind isEqual:@"keyboard"]) {
        self.pane.editingNumber=[body[@"active"] boolValue]; [self.pane updateBar];
    } else if ([kind isEqual:@"draft"] && [body[@"token"] isEqual:self.record[@"token"]] &&
               [body[@"draft"] isKindOfClass:NSDictionary.class]) {
        NSMutableDictionary *r=[self.record mutableCopy];r[@"draft"]=body[@"draft"];self.record=[r copy];
        [self writeRecord];
    }
}
- (void)webView:(WKWebView *)webView runJavaScriptConfirmPanelWithMessage:(NSString *)message
   initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(BOOL))reply {
    OWPane *pane = self.pane;
    if (webView != self.web || !frame.isMainFrame || !pane.view.window ||
        pane.tabBarController.presentedViewController || pane.presentedViewController) {
        reply(NO);
        return;
    }
    UIAlertController *alert = [UIAlertController alertControllerWithTitle:@"确定要一键拉满吗？"
        message:message preferredStyle:UIAlertControllerStyleAlert];
    UIAlertAction *cancel = [UIAlertAction actionWithTitle:@"取消" style:UIAlertActionStyleCancel
        handler:^(UIAlertAction *action) { reply(NO); }];
    [alert addAction:cancel];
    [alert addAction:[UIAlertAction actionWithTitle:@"确认拉满" style:UIAlertActionStyleDestructive
        handler:^(UIAlertAction *action) { reply(YES); }]];
    alert.preferredAction = cancel;
    [pane presentViewController:alert animated:YES completion:nil];
}
- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)a decisionHandler:(void (^)(WKNavigationActionPolicy))decision {
    NSURL *u=a.request.URL;
    BOOL local=u.isFileURL && [u.URLByStandardizingPath.path isEqual:self.entry.URLByStandardizingPath.path];
    decision(local && (!a.targetFrame || a.targetFrame.isMainFrame) ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)webView {
    self.ready=NO;self.busy=NO;[self.pane updateBar];
    [self.web loadFileURL:self.entry allowingReadAccessToURL:self.entry.URLByDeletingLastPathComponent];
}
- (void)webView:(WKWebView *)wv didFailProvisionalNavigation:(WKNavigation *)nav withError:(NSError *)error {
    if(error.code!=NSURLErrorCancelled) OWAlert(self.pane,@"编辑器未能载入",error.localizedDescription);
}
- (void)presentSheet:(OWCodeSheet *)sheet {
    sheet.workspace=self;
    UINavigationController *nav=[[UINavigationController alloc] initWithRootViewController:sheet];
    nav.modalPresentationStyle=UIModalPresentationFormSheet;
    nav.preferredContentSize=CGSizeMake(550,620);
    if (nav.sheetPresentationController) {
        nav.sheetPresentationController.detents=@[[UISheetPresentationControllerDetent largeDetent]];
        nav.sheetPresentationController.prefersGrabberVisible=YES;
    }
    [self.pane presentViewController:nav animated:YES completion:nil];
}
- (void)showImporter {
    if(!self.ready || self.busy || self.pane.presentedViewController) return;
    [self finish];
    [self presentSheet:[OWCodeSheet new]];
}
- (void)loadCode:(NSString *)code from:(OWCodeSheet *)sheet {
    [sheet setWorking:YES]; [self setBusyState:YES]; NSString *token=NSUUID.UUID.UUIDString;
    sheet.status.text=[code hasPrefix:@"OWEM1."] ? @"正在读取存档…" : @"正在从游戏云服务器读取存档…";
    [self call:@"await OWMobile.importCode(code,token,page)" args:@{@"code":code,@"token":token,@"page":self.pane.section ?: @"basic"}
          done:^(id longCode,NSString *error) {
        [sheet setWorking:NO];[self setBusyState:NO];
        if(error || ![longCode isKindOfClass:NSString.class] || ![longCode hasPrefix:@"OWEM1."]) {
            sheet.status.text=error ?: @"未取得完整长存档码，请重新导入。";
            UIAccessibilityPostNotification(UIAccessibilityAnnouncementNotification,sheet.status.text);
            return;
        }
        self.record=@{@"code":longCode,@"token":token};[self writeRecord];self.hasSave=YES;[self.pane updateBar];
        [sheet dismissViewControllerAnimated:YES completion:^{
            UIAccessibilityPostNotification(UIAccessibilityAnnouncementNotification,@"存档已导入");
        }];
    }];
}
- (void)showExporter { [self showExportSheet:NO]; }
- (void)showOriginal { [self showExportSheet:YES]; }
- (void)showExportSheet:(BOOL)original {
    if(!self.ready || !self.hasSave || self.busy || self.pane.presentedViewController) return;
    [self finish];[self setBusyState:YES];
    [self call:(original ? @"OWMobile.originalSave()" : @"OWMobile.exportSave()") args:nil done:^(id info,NSString *error) {
        [self setBusyState:NO];
        if(error || ![info isKindOfClass:NSDictionary.class] || ![info[@"code"] isKindOfClass:NSString.class]) {OWAlert(self.pane,@"导出失败",error ?: @"没有取得存档码。");return;}
        OWCodeSheet *sheet=[OWCodeSheet new];sheet.exporting=YES;sheet.code=info[@"code"];sheet.info=info;
        [self presentSheet:sheet];
    }];
}
- (void)shareCode:(NSString *)code format:(NSString *)format info:(NSDictionary *)info from:(OWCodeSheet *)sheet {
    [sheet setWorking:YES];sheet.status.text=@"正在准备文件…";
    [self call:@"OWMobile.bytes(code,format)" args:@{@"code":code,@"format":format} done:^(id value,NSString *error) {
        if(error || ![value isKindOfClass:NSString.class]) {[sheet setWorking:NO];sheet.status.text=error ?: @"文件生成失败。";return;}
        dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0), ^{
            NSData *data=[[NSData alloc] initWithBase64EncodedString:value options:0];
            NSURL *dir=[NSFileManager.defaultManager.temporaryDirectory URLByAppendingPathComponent:NSUUID.UUID.UUIDString isDirectory:YES];
            NSError *io=nil;
            NSString *club=info[@"club"] ?: @"俱乐部";
            if(club.length>60)club=[club substringWithRange:[club rangeOfComposedCharacterSequencesForRange:NSMakeRange(0,60)]];
            NSMutableCharacterSet *bad=[NSCharacterSet.controlCharacterSet mutableCopy];
            [bad addCharactersInString:@"/\\:*?\"<>|"];
            club=[[club componentsSeparatedByCharactersInSet:bad] componentsJoinedByString:@"_"];
            NSString *name=[NSString stringWithFormat:@"存档码_%@_第%ld周.%@",club,(long)[info[@"week"] integerValue],format];
            NSURL *file=[dir URLByAppendingPathComponent:name isDirectory:NO];
            BOOL ok=data && [NSFileManager.defaultManager createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:&io]
                         && [data writeToURL:file options:NSDataWritingAtomic error:&io];
            dispatch_async(dispatch_get_main_queue(), ^{
                [sheet setWorking:NO];
                if(!ok){sheet.status.text=io.localizedDescription ?: @"无法写入文件。";return;}
                UIActivityViewController *share=[[UIActivityViewController alloc] initWithActivityItems:@[file] applicationActivities:nil];
                share.popoverPresentationController.sourceView=sheet.shareButton;
                share.popoverPresentationController.sourceRect=sheet.shareButton.bounds;
                share.completionWithItemsHandler=^(UIActivityType type,BOOL completed,NSArray *items,NSError *err) {
                    sheet.status.text=err.localizedDescription ?: (completed ? @"文件已交给系统。" : @"已取消分享。");
                    [NSFileManager.defaultManager removeItemAtURL:dir error:nil];
                };
                sheet.status.text=@"可选择「存储到文件」或其他应用。";
                if(sheet.view.window)[sheet presentViewController:share animated:YES completion:nil];
                else [NSFileManager.defaultManager removeItemAtURL:dir error:nil];
            });
        });
    }];
}
@end

@implementation OWPane
- (void)viewDidLoad { [super viewDidLoad]; self.view.backgroundColor=UIColor.systemGroupedBackgroundColor; }
- (void)viewWillAppear:(BOOL)animated { [super viewWillAppear:animated];[self.workspace activate:self]; }
- (void)updateBar {
    UIBarButtonItem *import=[[UIBarButtonItem alloc] initWithTitle:@"导入" style:UIBarButtonItemStylePlain target:self.workspace action:@selector(showImporter)];
    import.enabled=self.workspace.ready && !self.workspace.busy;
    self.navigationItem.leftBarButtonItem=import;
    if(self.editingNumber) {
        self.navigationItem.rightBarButtonItems=@[[[UIBarButtonItem alloc] initWithTitle:@"完成输入" style:UIBarButtonItemStyleDone target:self.workspace action:@selector(finish)]];
    } else {
        UIBarButtonItem *out=[[UIBarButtonItem alloc] initWithTitle:@"导出" style:UIBarButtonItemStyleDone target:self.workspace action:@selector(showExporter)];
        out.enabled=self.workspace.ready && self.workspace.hasSave && !self.workspace.busy;
        UIBarButtonItem *original=[[UIBarButtonItem alloc] initWithTitle:@"原码" style:UIBarButtonItemStylePlain target:self.workspace action:@selector(showOriginal)];
        original.accessibilityLabel=@"另存导入的原码";
        original.enabled=out.enabled;
        self.navigationItem.rightBarButtonItems=@[out, original];
    }
}
@end

@interface OWSceneDelegate : UIResponder <UIWindowSceneDelegate>
@property(nonatomic,strong) UIWindow *window;
@property(nonatomic,strong) OWWorkspace *workspace;
@property(nonatomic) BOOL attemptedNetworkAccess;
@end
@implementation OWSceneDelegate
- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session options:(UISceneConnectionOptions *)options {
    if(![scene isKindOfClass:UIWindowScene.class])return;
    self.workspace=[OWWorkspace new];
    NSMutableArray *tabs=[NSMutableArray array];
    NSArray *pages=@[@[@"basic",@"基础修改",@"slider.horizontal.3"],@[@"advanced",@"进阶修改",@"person.crop.rectangle"],@[@"heroes",@"英雄熟练度",@"scope"],@[@"mode",@"模式专属修改",@"trophy"],@[@"market",@"转会市场",@"arrow.left.arrow.right"]];
    for(NSArray *page in pages) {
        OWPane *p=[OWPane new];p.workspace=self.workspace;p.section=page[0];p.title=page[1];
        UINavigationController *n=[[UINavigationController alloc] initWithRootViewController:p];
        n.tabBarItem=[[UITabBarItem alloc] initWithTitle:page[1] image:[UIImage systemImageNamed:page[2]] tag:tabs.count];
        [tabs addObject:n];
    }
    UITabBarController *root=[UITabBarController new];root.viewControllers=tabs;
    self.window=[[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
    self.window.tintColor=UIColor.systemTealColor;self.window.rootViewController=root;[self.window makeKeyAndVisible];
}
- (void)sceneWillResignActive:(UIScene *)scene { [self.workspace finish]; }
- (void)sceneDidBecomeActive:(UIScene *)scene {
    // iOS presents its wireless-data choice on eligible devices when networking starts.
    NSString *key = @"gameCloudReachable";
    NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
    if (self.attemptedNetworkAccess || [defaults boolForKey:key]) return;
    self.attemptedNetworkAccess = YES;
    NSURLSessionConfiguration *config = NSURLSessionConfiguration.ephemeralSessionConfiguration;
    config.waitsForConnectivity = YES;
    config.allowsCellularAccess = YES;
    config.timeoutIntervalForResource = 60;
    NSURLSession *session = [NSURLSession sessionWithConfiguration:config];
    NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:[NSURL URLWithString:@"https://owem.xiaoyouwanshiwu.com/"]];
    request.HTTPMethod = @"HEAD";
    [[session dataTaskWithRequest:request completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        if (!error && [response isKindOfClass:NSHTTPURLResponse.class]) [defaults setBool:YES forKey:key];
    }] resume];
    [session finishTasksAndInvalidate];
}
@end

@interface OWAppDelegate : UIResponder <UIApplicationDelegate>
@end
@implementation OWAppDelegate
- (BOOL)application:(UIApplication *)app didFinishLaunchingWithOptions:(NSDictionary *)options {return YES;}
- (UISceneConfiguration *)application:(UIApplication *)app configurationForConnectingSceneSession:(UISceneSession *)session options:(UISceneConnectionOptions *)options {
    UISceneConfiguration *config = [[UISceneConfiguration alloc] initWithName:@"Editor" sessionRole:session.role];
    config.sceneClass = UIWindowScene.class;
    config.delegateClass = OWSceneDelegate.class;
    return config;
}
@end

int main(int argc,char **argv) {
    @autoreleasepool { return UIApplicationMain(argc,argv,nil,NSStringFromClass(OWAppDelegate.class)); }
}
