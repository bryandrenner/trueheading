# Reports what this workstation lacks, changing nothing. --quiet prints only that.
[no-exit-message]
check *flags:
    @node ../../tools/commands/src/machine-check.ts {{flags}}
